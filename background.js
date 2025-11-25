chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "PROCESS_CONVERSATION") {
    processConversation(request.data)
      .then(response => sendResponse({ success: true, response }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true; 
  }
});

async function processConversation(data) {
  const config = await chrome.storage.sync.get(['geminiKey', 'slackToken', 'slackChannel']);
  
  console.log("Configurações carregadas:", { 
    hasGemini: !!config.geminiKey, 
    hasSlack: !!config.slackToken,
    channel: config.slackChannel 
  });

  if (!config.geminiKey || !config.slackToken) {
    throw new Error("Configurações ausentes! Clique no ícone da extensão e preencha a API Key do Gemini e o Token do Slack.");
  }

  // Define canal padrão se o usuário não preencheu
  const channel = config.slackChannel || "#ligaram-para-tagory";

  let finalConversationText = data.conversationText;

  // 1. Processar Áudios (Se houver)
  if (data.audioList && data.audioList.length > 0) {
    const transcripts = [];
    
    for (const audio of data.audioList) {
        try {
            const text = await transcribeAudioGoogle(audio.content, config.geminiKey);
            transcripts.push(`[ÁUDIO TRANSCRITO #${audio.id}]: "${text}"`);
        } catch (e) {
            console.error("Erro na transcrição", e);
            transcripts.push(`[ÁUDIO #${audio.id}]: (Erro na transcrição: ${e.message})`);
        }
    }

    if (transcripts.length > 0) {
        finalConversationText += "\n\n--- TRANSCRIÇÕES DE ÁUDIO RECENTES ---\n" + transcripts.join('\n');
    }
  }

  // 2. Resumir tudo via Gemini
  let summary = await generateSummary(finalConversationText, config.geminiKey);

  // Limpeza de segurança para Markdown do Slack
  summary = summary.replace(/\*\*/g, '*'); // Troca ** por *
  summary = summary.replace(/^###\s*/gm, '*'); // Troca ### por *
  summary = summary.replace(/^##\s*/gm, '*'); // Troca ## por *

  // 3. Enviar para o Slack (Usando Bot Token)
  await sendToSlack(summary, data.contactName, config.slackToken, channel);

  return "Processo concluído!";
}

// Transcrição usando Google Cloud Speech-to-Text API
async function transcribeAudioGoogle(base64Audio, apiKey) {
    const url = `https://speech.googleapis.com/v1/speech:recognize?key=${apiKey}`;
    
    const body = {
        config: {
            encoding: "OGG_OPUS",
            sampleRateHertz: 16000,
            languageCode: "pt-BR",
            model: "default"
        },
        audio: {
            content: base64Audio
        }
    };

    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });

    const json = await response.json();

    if (json.error) throw new Error(json.error.message);

    if (json.results && json.results.length > 0) {
        return json.results.map(r => r.alternatives[0].transcript).join(' ');
    } else {
        return "(Áudio vazio ou inaudível)";
    }
}

async function generateSummary(text, apiKey) {
  const prompt = `
    Você é um assistente de suporte inteligente da Tagory.
    Analise o seguinte histórico de chat (incluindo transcrições de áudio).
    
    Gere um resumo formatado EXCLUSIVAMENTE para o Slack (mrkdwn):
    - Use *negrito* com um único asterisco (não use **).
    - Não use headers Markdown (###). Use *Negrito* para títulos.
    - Use listas com • ou -.
    
    Estrutura da resposta:
    *1. Problema Principal:*
    [Resumo do problema]

    *2. Pontos de Ação Pendentes:*
    [Lista de ações]

    *3. Sentimento do Cliente:*
    [Resumo do sentimento]
    
    Histórico Completo:
    ${text}
  `;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    })
  });

  const json = await response.json();

  if (json.error) throw new Error(`Erro Gemini: ${json.error.message}`);

  try {
    return json.candidates[0].content.parts[0].text;
  } catch (e) {
    throw new Error("Erro ao ler resposta do Gemini.");
  }
}

// Nova função usando Bot Token
async function sendToSlack(summary, contactName, botToken, channel) {
  const url = "https://slack.com/api/chat.postMessage";

  const payload = {
    channel: channel,
    text: `🚨 *Resumo de Atendimento Tagory* - ${contactName}`,
    blocks: [
      {
        type: "header",
        text: { type: "plain_text", text: `Contato: ${contactName}` }
      },
      {
        type: "section",
        text: { type: "mrkdwn", text: summary }
      },
      {
        type: "context",
        elements: [{ type: "mrkdwn", text: "Enviado via Tagory Chrome Extension" }]
      }
    ]
  };

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${botToken}`
    },
    body: JSON.stringify(payload)
  });

  const json = await response.json();

  if (!json.ok) {
    // Erros comuns: 'channel_not_found' (bot não está no canal), 'invalid_auth'
    throw new Error(`Erro Slack API: ${json.error}`);
  }
}