const loginEntryButton = document.querySelector('#login-accounts');
const loginEntryStatus = document.querySelector('#login-entry-status');
loginEntryButton.addEventListener('click', async () => {
  loginEntryButton.disabled = true;
  loginEntryStatus.hidden = true;
  loginEntryStatus.textContent = '';
  try {
    await globalThis.OfferMessages.request('popup', 'OFFER_LOGIN_OPEN');
  } catch (error) {
    loginEntryStatus.textContent = error.message || '账号窗口打开失败，请重试。';
    loginEntryStatus.hidden = false;
  } finally {
    loginEntryButton.disabled = false;
  }
});
