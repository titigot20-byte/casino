/* casino-game-sdk.js — inclus dans chaque jeu */
const CasinoSDK = (() => {
  let balance = 0;
  const callbacks = {};

  // Ask parent for balance
  window.addEventListener('message', e => {
    if (e.data?.type === 'balanceUpdate') {
      balance = e.data.balance || 0;
      document.querySelectorAll('.sdk-balance').forEach(el => el.textContent = balance.toFixed(2) + '€');
      if (e.data.winAmount !== undefined && callbacks.onResult) {
        callbacks.onResult(e.data.winAmount, e.data.delta);
      }
    }
  });

  window.parent.postMessage({ type: 'getBalance' }, '*');

  function placeBet(gameName, betAmount, outcome, multiplier) {
    return new Promise(resolve => {
      callbacks.onResult = (winAmount, delta) => { resolve({ winAmount, delta }); };
      window.parent.postMessage({ type: 'gameBet', game: gameName, betAmount, outcome, multiplier }, '*');
    });
  }

  function getBalance() { return balance; }

  return { placeBet, getBalance };
})();
