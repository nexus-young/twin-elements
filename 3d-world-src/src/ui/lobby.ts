import { DirectLink } from '../net/link';
import { newCode, readCode, Session, type Seat } from '../net/session';
import { HERO_NAMES } from '../core/types';
import { $ } from './ui';

const KEEP = 'twin-elements-3d:seat';

/** The part of the title where two devices find each other. */
export class Lobby {
  readonly link: DirectLink;
  readonly session: Session;
  private since = 0;

  constructor(private began: () => void, heard: () => void) {
    this.link = new DirectLink(() => { this.session.update(); heard(); });
    this.session = new Session(this.link, (seat) => { this.keep(seat); this.show(); });
    // A line has to notice silence by itself, and has to be heard while nothing is drawn.
    setInterval(() => { if (!this.session.code) return; this.session.update(); if (!this.session.going) { this.session.send(); this.show(); } }, 500);
    let gone = 0;
    document.addEventListener('visibilitychange', () => { if (document.hidden) gone = performance.now(); else this.link.wake(performance.now() - gone); });
    // A phone that changes between Wi-Fi and its own network keeps its old lines, but nothing gets through them any more.
    addEventListener('online', () => this.link.wake(1e9));
    (navigator as Navigator & { connection?: EventTarget }).connection?.addEventListener?.('change', () => { if (this.link.silence(this.session.mateId) > 1.5) this.link.wake(1e9); });
    addEventListener('pageshow', (e) => { if (e.persisted) this.link.wake(1e9); });
    addEventListener('pagehide', () => { if (this.session.code) this.link.send({}); });
    addEventListener('hashchange', () => { const code = readCode(location.hash); if (code && code !== this.session.code && !this.session.going) this.join(code); });

    $('#two').addEventListener('click', () => this.sit({ code: newCode(), host: true, hero: 0, going: false }));
    const box = $<HTMLDialogElement>('#joinbox'), input = $<HTMLInputElement>('#codein');
    $('#bycode').addEventListener('click', () => { input.value = ''; $('#codebad').textContent = ''; box.showModal(); input.focus(); });
    $('#joinshut').addEventListener('click', () => box.close());
    box.querySelector('form')!.addEventListener('submit', (e) => {
      const code = readCode(input.value);
      if (code) return this.join(code);
      e.preventDefault();
      $('#codebad').textContent = 'The code has 5 letters and numbers.';
    });
    ([0, 1] as const).forEach((i) => $(`#pick${i}`).addEventListener('click', () => this.session.pick(i)));
    $('#startduo').addEventListener('click', () => this.session.start());
    $('#leave').addEventListener('click', () => this.session.leave());
    const copy = $('#copy'), url = $<HTMLInputElement>('#url');
    copy.addEventListener('click', async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(url.value); ok = true; } catch { url.focus(); url.select(); try { ok = document.execCommand('copy'); } catch { /* it stays selected */ } }
      copy.textContent = ok ? 'Copied' : 'Copy it by hand';
      setTimeout(() => { copy.textContent = 'Copy link'; }, 2000);
    });
    $('#sharelink').hidden = !navigator.share;
    $('#sharelink').addEventListener('click', () => { navigator.share({ title: 'Twin Elements', text: 'Play Twin Elements with me', url: url.value }).catch(() => { /* closed */ }); });
  }

  /** Goes back to the game this tab was in, or to the one in the address. */
  open(): void {
    const code = readCode(location.hash);
    let seat: Seat | null = null;
    try { seat = JSON.parse(sessionStorage.getItem(KEEP) ?? 'null'); } catch { /* start fresh */ }
    if (seat && readCode(`join-${seat.code}`) && (!code || code === seat.code)) this.sit({ code: seat.code, host: !!seat.host, hero: seat.hero === 1 ? 1 : 0, going: !!seat.host && !!seat.going });
    else if (code) this.join(code);
  }

  private join(code: string): void { this.sit({ code, host: false, hero: 1, going: false }); }
  private sit(seat: Seat): void { this.session.leave(); this.since = performance.now(); this.session.sit(seat); }

  private keep(seat: Seat | null): void {
    try { if (seat) sessionStorage.setItem(KEEP, JSON.stringify(seat)); else sessionStorage.removeItem(KEEP); } catch { /* private windows may refuse */ }
    try { history.replaceState(null, '', seat ? `#join-${seat.code}` : location.pathname + location.search); } catch { /* the address stays */ }
  }

  private show(): void {
    const s = this.session, here = !!s.mate, name = HERO_NAMES[s.hero];
    if (s.going) return this.began();
    if (!$('#levels').hidden || !$('#results').hidden) return;
    $('#front').hidden = !!s.code; $('#lobby').hidden = !s.code;
    if (!s.code) return;
    $('#code').textContent = s.code; $<HTMLInputElement>('#url').value = `${location.origin}${location.pathname}#join-${s.code}`;
    $('#invite').hidden = !s.host || here;
    $('#startduo').hidden = !s.host; $<HTMLButtonElement>('#startduo').disabled = !here;
    ([0, 1] as const).forEach((i) => { const b = $<HTMLButtonElement>(`#pick${i}`); b.setAttribute('aria-pressed', String(s.hero === i)); b.disabled = !s.host; });
    $('#who').hidden = !s.host;
    const lost = !this.link.up && !here, slow = performance.now() - this.since > 12000;
    const say = lost ? (slow ? 'Can\'t connect yet. Check your internet connection. Still trying…' : 'Connecting…')
      : s.host ? (here ? 'Player 2 is here. Press Start when you are ready.' : 'Choose your hero while you wait for Player 2.')
        : here ? `You play ${name}. Player 1 will start the game.`
          : s.trouble === 'full' ? 'This game already has two players. If you just left it, wait a few seconds.' : `Looking for game ${s.code.toUpperCase()}. Ask Player 1 to keep their page open.`;
    if ($('#say').textContent !== say) $('#say').textContent = say;
  }
}
