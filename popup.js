document.getElementById('saveBtn').addEventListener('click', () => {
  const geminiKey = document.getElementById('geminiKey').value;
  const slackToken = document.getElementById('slackToken').value;
  const slackChannel = document.getElementById('slackChannel').value;
  
  chrome.storage.sync.set({ geminiKey, slackToken, slackChannel }, () => {
    if (chrome.runtime.lastError) {
      alert('Não foi possível salvar: ' + chrome.runtime.lastError.message);
    } else {
      alert('Salvo com sucesso!');
      const status = document.getElementById('status');
      status.style.display = 'block';
      setTimeout(() => status.style.display = 'none', 2000);
    }
  });
});

// Carregar valores salvos
chrome.storage.sync.get(['geminiKey', 'slackToken', 'slackChannel'], (items) => {
  if (items.geminiKey) document.getElementById('geminiKey').value = items.geminiKey;
  if (items.slackToken) document.getElementById('slackToken').value = items.slackToken;
  if (items.slackChannel) document.getElementById('slackChannel').value = items.slackChannel;
});
