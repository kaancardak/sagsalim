(function () {
  if (Auth.token) { location.href = 'dashboard.html'; return; }

  const $ = (id) => document.getElementById(id);
  const tabLogin = $('tab-login'), tabReg = $('tab-register');
  const formLogin = $('form-login'), formReg = $('form-register');
  const msg = $('msg');

  function showMsg(text, type) {
    msg.innerHTML = `<div class="auth-msg ${type}">${text}</div>`;
  }
  function clearMsg() { msg.innerHTML = ''; }

  tabLogin.onclick = () => {
    tabLogin.classList.add('active'); tabReg.classList.remove('active');
    formLogin.classList.remove('hidden'); formReg.classList.add('hidden'); clearMsg();
  };
  tabReg.onclick = () => {
    tabReg.classList.add('active'); tabLogin.classList.remove('active');
    formReg.classList.remove('hidden'); formLogin.classList.add('hidden'); clearMsg();
  };

  async function doLogin() {
    const email = $('l-email').value.trim();
    const password = $('l-pass').value;
    if (!email || !password) return showMsg('E-posta ve parola gerekli.', 'err');
    $('btn-login').disabled = true;
    const res = await api('POST', '/auth/login', { email, password });
    $('btn-login').disabled = false;
    if (!res.ok) return showMsg(res.error, 'err');
    Auth.save(res.data.token, res.data.user);
    location.href = 'dashboard.html';
  }

  async function doRegister() {
    const name = $('r-name').value.trim();
    const email = $('r-email').value.trim();
    const password = $('r-pass').value;
    if (!name || !email || password.length < 6)
      return showMsg('Tüm alanları doldurun (parola en az 6 karakter).', 'err');
    $('btn-register').disabled = true;
    const res = await api('POST', '/auth/register', { name, email, password });
    $('btn-register').disabled = false;
    if (!res.ok) return showMsg(res.error, 'err');
    Auth.save(res.data.token, res.data.user);
    location.href = 'dashboard.html';
  }

  $('btn-login').onclick = doLogin;
  $('btn-register').onclick = doRegister;

  $('l-pass').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
  $('r-pass').addEventListener('keydown', (e) => { if (e.key === 'Enter') doRegister(); });
})();
