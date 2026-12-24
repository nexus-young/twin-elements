// Adds a way back to the homepage to both versions of the 2D game. It reads nothing from the game and changes nothing in it, and it brings in account.js, which looks after the saves.
// It shows on the game's own menus and whenever play is paused, never over a level being played.
{
  const link = document.createElement('a'), style = document.createElement('style');
  link.href = './'; link.id = 'gohome';
  link.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.500 11.500 12 4l8.500 7.500M6 10v9.500h4.500V14h3v5.500H18V10"/></svg>Home';
  style.textContent = `#gohome{position:absolute;left:max(12px,env(safe-area-inset-left));top:max(12px,env(safe-area-inset-top));z-index:50;display:inline-flex;align-items:center;gap:7px;min-height:44px;padding:2px 16px 0 12px;font:700 17px/1 "Baloo 2","Arial Rounded MT Bold","Trebuchet MS",sans-serif;color:#fff;background:#2b2140e6;border:2px solid #f2ecff;border-radius:99px;text-decoration:none}
#gohome:hover{background:#44346a}#gohome:focus-visible{outline:4px solid #fff;outline-offset:2px}
#gohome svg{width:22px;height:22px;margin-top:-3px;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
body:has(#lobby:not([hidden])) #gohome,body:has(#menu:not([hidden])) #gohome{position:relative;left:0;top:0;margin:12px 0 0 16px}
body:has(#play:not([hidden])) #gohome{position:fixed}
body:has(#play:not([hidden]) #box[hidden]) #gohome{display:none}`;
  document.head.append(style);
  document.body.prepend(link);
  // Keeps the progress of a player who logged in on the homepage.
  const saves = document.createElement('script'); saves.src = 'home/account.js?v=a43bc02a'; document.body.append(saves);
}
