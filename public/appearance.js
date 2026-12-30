// Run before the first stylesheet paints, including for a manual override in a light OS.
(() => {
  const key = 'make-it-miss.appearance'
  const root = document.documentElement
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  let preference = new URLSearchParams(location.search).get('theme')
  if (!preference) {
    try { preference = localStorage.getItem(key) } catch { /* preference storage is optional */ }
  }
  if (preference !== 'light' && preference !== 'dark') preference = 'system'
  function render() {
    const dark = preference === 'dark' || (preference === 'system' && media.matches)
    root.dataset.appearance = preference
    root.dataset.theme = dark ? 'dark' : 'light'
    root.style.colorScheme = root.dataset.theme
    root.style.backgroundColor = dark ? '#121318' : '#f7f7fa'
    document.querySelector('meta[name=theme-color]').content = dark ? '#121318' : '#f7f7fa'
    window.dispatchEvent(new Event('appearancechange'))
  }
  window.addEventListener('setappearance', event => {
    if (!['light', 'dark', 'system'].includes(event.detail)) return
    preference = event.detail
    try { localStorage.setItem(key, preference) } catch { /* keep the selection for this page */ }
    const url = new URL(location.href)
    if (url.searchParams.has('theme')) {
      url.searchParams.set('theme', preference)
      history.replaceState(null, '', url)
    }
    render()
  })
  media.addEventListener('change', () => { if (preference === 'system') render() })
  window.addEventListener('storage', event => {
    if (event.key !== key) return
    preference = event.newValue === 'dark' || event.newValue === 'light' ? event.newValue : 'system'
    render()
  })
  render()
})()
