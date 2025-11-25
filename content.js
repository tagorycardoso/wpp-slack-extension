// Aguarda o carregamento da página
console.log("Tagory Helper carregado.");

function addFloatingButton() {
  if (document.getElementById('tagory-btn')) return;

  const btn = document.createElement('button');
  btn.id = 'tagory-btn';
  btn.innerText = '🤖 Analisar Chat';
  btn.style.cssText = `
    position: fixed;
    top: 80px;
    right: 20px;
    z-index: 9999;
    padding: 10px 15px;
    background-color: #25D366;
    color: white;
    border: none;
    border-radius: 50px;
    box-shadow: 0 4px 6px rgba(0,0,0,0.1);
    cursor: pointer;
    font-weight: bold;
    font-family: sans-serif;
  `;
  
  btn.onclick = extractAndProcess;
  document.body.appendChild(btn);
}

// Verifica periodicamente se o botão precisa ser reinserido
setInterval(addFloatingButton, 3000);

function getTodayDateString() {
  const today = new Date();
  return today.toLocaleDateString('pt-BR'); 
}

// Função auxiliar para converter Blob em Base64
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function extractAndProcess() {
  const btn = document.getElementById('tagory-btn');
  btn.innerText = '⏳ Lendo Chat...';
  btn.disabled = true;

  try {
    // 1. Capturar Mensagens e Tentar Identificar Contato
    const messageNodes = document.querySelectorAll('div[data-pre-plain-text]');
    let conversationLog = [];
    let contactName = "Desconhecido";
    let foundNameInMessages = false;

    messageNodes.forEach(node => {
      const meta = node.getAttribute('data-pre-plain-text');
      
      // Tenta extrair nome se for mensagem recebida (message-in) e ainda não tiver achado
      if (!foundNameInMessages && node.closest('.message-in')) {
         // Formato esperado: "[HH:MM, DD/MM/YYYY] Nome: "
         const match = meta.match(/] (.*?):/);
         if (match && match[1]) {
             contactName = match[1];
             foundNameInMessages = true;
         }
      }

      const textSpan = node.querySelector('span.selectable-text span');
      let textContent = textSpan ? textSpan.innerText : "[Mídia/Arquivo]";
      conversationLog.push(`${meta} ${textContent}`);
    });

    // 2. Fallback: Se não achou nas mensagens, tenta o Header
    if (!foundNameInMessages) {
        const mainHeader = document.querySelector('#main header');
        if (mainHeader) {
            const titleEl = mainHeader.querySelector('span[title]');
            const nameEl = mainHeader.querySelector('div[role="button"] span[dir="auto"]');
            
            if (titleEl) {
                contactName = titleEl.getAttribute('title');
            } else if (nameEl) {
                contactName = nameEl.innerText;
            }
        }
    }

    // 3. Capturar e Preparar Áudios
    // O WhatsApp Web usa tags <audio> com src="blob:..."
    const audioElements = document.querySelectorAll('audio');
    const audioDataList = [];

    if (audioElements.length > 0) {
      btn.innerText = `⏳ Baixando ${audioElements.length} áudios...`;
      
      for (let i = 0; i < audioElements.length; i++) {
        const audio = audioElements[i];
        if (audio.src && audio.src.startsWith('blob:')) {
            try {
                // Fetch no blob URL local
                const response = await fetch(audio.src);
                const blob = await response.blob();
                const base64Data = await blobToBase64(blob);
                
                // Remove o prefixo "data:audio/ogg;base64," para enviar puro
                const base64Content = base64Data.split(',')[1];
                
                audioDataList.push({
                    id: i + 1,
                    content: base64Content
                });
            } catch (e) {
                console.warn(`Falha ao ler áudio ${i}:`, e);
                conversationLog.push(`[ERRO DE SISTEMA]: Falha ao ler áudio número ${i+1}`);
            }
        }
      }
    }

    if (conversationLog.length === 0 && audioDataList.length === 0) {
      alert("Nenhuma mensagem ou áudio encontrado.");
      resetBtn();
      return;
    }

    btn.innerText = '⏳ Enviando p/ IA...';

    const fullText = conversationLog.join('\n');

    // 4. Enviar para Background
    chrome.runtime.sendMessage({
      action: "PROCESS_CONVERSATION",
      data: {
        contactName: contactName,
        conversationText: fullText,
        audioList: audioDataList // Lista de objetos { id, content (base64) }
      }
    }, (response) => {
      if (response && response.success) {
        alert("Sucesso! Resumo enviado ao Slack.");
      } else {
        alert("Erro: " + (response.error || "Desconhecido"));
      }
      resetBtn();
    });

  } catch (err) {
    console.error(err);
    alert("Erro ao processar. Verifique o console (F12) para detalhes.");
    resetBtn();
  }
}

function resetBtn() {
  const btn = document.getElementById('tagory-btn');
  btn.innerText = '🤖 Analisar Chat';
  btn.disabled = false;
}