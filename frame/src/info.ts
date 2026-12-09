// "How to use" screen for the iPad app (ⓘ button). Pure: builds the content; main.ts draws it.

/** Written into state.json by `npm run ipad:sync`. */
export interface SyncInfo {
  adminUrl: string;
  ipadHost: string;
  projectDir: string;
  syncedAt: string; // ISO time of the sync
}

export interface InfoLine {
  text: string;
  /** a command or address, shown in a monospace box */
  code?: string;
}

export interface InfoSection {
  title: string;
  lines: InfoLine[];
}

function pad(n: number): string {
  return n < 10 ? '0' + n : String(n);
}

function when(iso: string): string {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '?';
  return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

export function infoSections(info: SyncInfo | null, photoCount: number, lang: 'pt' | 'en'): InfoSection[] {
  var i = info || { adminUrl: 'http://<ip-do-mac>:8080/admin', ipadHost: '?', projectDir: '~/personal/random/moldura', syncedAt: '' };
  var pt = lang === 'pt';
  return [
    {
      title: pt ? 'Trocar fotos e ajustes' : 'Change photos and settings',
      lines: [
        { text: pt ? '1. No Mac, abra o Terminal e inicie o servidor:' : '1. On the Mac, open Terminal and start the server:', code: 'cd ' + i.projectDir + ' && npm start' },
        { text: pt ? '2. No celular ou no Mac (mesmo Wi-Fi), abra o painel:' : '2. On the phone or the Mac (same Wi-Fi), open the admin page:', code: i.adminUrl },
        { text: pt ? '3. Depois das mudanças, envie para o iPad (em outra aba do Terminal):' : '3. After your changes, send them to the iPad (in another Terminal tab):', code: 'cd ' + i.projectDir + ' && npm run ipad:sync' },
        {
          text: pt
            ? 'O iPad atualiza em até 1 minuto. Se o endereço do painel não abrir, o IP do Mac mudou: veja com'
            : 'The iPad updates within a minute. If the admin address does not open, the Mac\'s IP changed: check it with',
          code: 'ipconfig getifaddr en0',
        },
        { text: pt ? 'Esqueceu a senha do painel? No Mac, na pasta do projeto:' : 'Forgot the admin password? On the Mac, in the project folder:', code: 'npm run reset-password' },
      ],
    },
    {
      title: pt ? 'Este iPad' : 'This iPad',
      lines: [
        { text: (pt ? 'Última sincronização: ' : 'Last sync: ') + (i.syncedAt ? when(i.syncedAt) : '?') + ' · ' + photoCount + (pt ? ' fotos' : ' photos') },
        { text: (pt ? 'Acesso pelo Mac (SSH), IP ' : 'Access from the Mac (SSH), IP ') + i.ipadHost + ':', code: 'ssh moldura-ipad' },
        { text: pt ? 'Toque na tela: voltar, pausar, avançar e este ⓘ.' : 'Tap the screen: back, pause, next and this ⓘ.' },
      ],
    },
    {
      title: pt ? 'Bom saber (nada expira)' : 'Good to know (nothing expires)',
      lines: [
        { text: pt ? '• O jailbreak e o app não expiram: nada precisa ser refeito de tempos em tempos.' : '• The jailbreak and the app do not expire: nothing needs redoing on a schedule.' },
        { text: pt ? '• Se o iPad reiniciar (ou a bateria acabar), abra o app Moldura de novo pela Tela de Início.' : '• If the iPad restarts (or the battery runs out), open the Moldura app again from the Home Screen.' },
        { text: pt ? '• Se o IP do iPad mudar, atualize HostName em ~/.ssh/config no Mac. Melhor: reserve o IP no roteador.' : '• If the iPad\'s IP changes, update HostName in ~/.ssh/config on the Mac. Better: reserve the IP in the router.' },
        { text: pt ? '• NÃO atualize nem restaure o iOS: apagaria tudo e voltaria ao 9.3.5 sem jailbreak (teria que refazer o downgrade).' : '• Do NOT update or restore iOS: it would erase everything and go back to 9.3.5 without a jailbreak (the downgrade would have to be redone).' },
        { text: pt ? '• O app recarrega sozinho uma vez por dia (à noite) para liberar memória.' : '• The app reloads itself once a day (at night) to free memory.' },
      ],
    },
    {
      title: pt ? 'Reinstalar ou atualizar o app' : 'Reinstall or update the app',
      lines: [
        { text: pt ? 'Passo a passo completo no projeto:' : 'Full step-by-step guide in the project:', code: 'docs/SETUP.md → 6. App do iPad' },
      ],
    },
  ];
}
