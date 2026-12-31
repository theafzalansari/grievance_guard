(function () {
  const fonts = document.getElementById('web-fonts')
  if (fonts.sheet) fonts.media = 'all'
  else fonts.addEventListener('load', () => { fonts.media = 'all' })
  try {
    var t = localStorage.getItem('gg_ui_theme_v2');
    if (t !== 'light') {
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
      document.documentElement.style.colorScheme = 'dark';
    }
  } catch (e) {}
})();
