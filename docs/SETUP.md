# Moldura — guia de instalação / setup guide

Português primeiro; English below each section.

---

## 1. Rodar no computador atual (testes) · Run on your current computer (testing)

Requisitos: Node.js LTS (22 ou mais novo). / Requires Node.js LTS (22+).

```bash
cd moldura
npm install
npm run geo:setup      # baixa a lista de cidades (uma vez, ~7 MB) / downloads the city list once
npm run build
npm start              # servidor em http://<ip-do-computador>:8080
```

Para desenvolver com recarregamento automático: `npm run dev` (painel em `http://<ip>:5173/admin/`).
For development with auto-reload: `npm run dev` (admin at `http://<ip>:5173/admin/`).

Descobrir o IP do computador / Find the computer's IP: macOS `ipconfig getifaddr en0`, Linux `hostname -I`.

1. No celular (mesma rede Wi-Fi), abra `http://<ip>:8080/admin` e crie a conta.
2. Crie uma coleção e envie fotos.
3. Abra **Link da moldura** — mostra o link e um QR code.

1. On your phone (same Wi-Fi), open `http://<ip>:8080/admin` and create the account.
2. Create a collection and upload photos.
3. Open **Frame link** — it shows the link and a QR code.

---

## 2. Preparar o iPad · Set up the iPad

1. No iPad, abra o **link da moldura** no Safari (digite-o ou use a câmera de outro aparelho para ler o QR e envie o link).
2. Compartilhar → **Adicionar à Tela de Início**. Abra sempre pelo ícone (fica em tela cheia).
3. Ajustes → Geral → **Bloqueio Automático → Nunca**.
4. Escolha a orientação e trave a rotação (chave lateral ou Central de Controle).
5. Opcional: Ajustes → Geral → Acessibilidade → **Acesso Guiado**, para o iPad ficar preso na moldura.
6. Deixe o iPad sempre na tomada.

1. On the iPad, open the **frame link** in Safari.
2. Share → **Add to Home Screen**. Always open it from that icon (full screen).
3. Settings → General → **Auto-Lock → Never**.
4. Pick an orientation and lock rotation (side switch or Control Center).
5. Optional: Settings → General → Accessibility → **Guided Access**, to keep the iPad in the frame.
6. Keep the iPad plugged in.

Se gerar um novo link no painel, o iPad precisa do link novo. / If you make a new link in the admin page, the iPad needs the new one.

---

## 3. Servidor definitivo (notebook antigo com Linux) · Permanent server (old laptop running Linux)

Assumindo Debian/Ubuntu Server. / Assuming Debian/Ubuntu Server.

### 3.1 Node e usuário · Node and user

```bash
sudo apt update && sudo apt install -y nodejs npm avahi-daemon ufw unattended-upgrades
node --version   # precisa ser 22+ / must be 22+ (senão use NodeSource / otherwise use NodeSource)

sudo useradd --system --home /var/lib/moldura --shell /usr/sbin/nologin moldura
sudo mkdir -p /opt/moldura /var/lib/moldura
sudo chown moldura:moldura /var/lib/moldura
```

### 3.2 Instalar o app · Install the app

Copie a pasta do projeto para `/opt/moldura` (sem `node_modules`, `data`, `dist`), depois:
Copy the project folder to `/opt/moldura` (without `node_modules`, `data`, `dist`), then:

```bash
cd /opt/moldura
sudo npm ci
sudo npm run build
sudo MOLDURA_DATA=/var/lib/moldura npm run geo:setup
sudo chown -R moldura:moldura /var/lib/moldura
```

Migrar fotos do computador de testes: copie a pasta `data/` inteira para `/var/lib/moldura/` (com o servidor parado) e rode o `chown` acima.
Migrating photos from the test computer: copy the whole `data/` folder into `/var/lib/moldura/` (server stopped) and run the `chown` above.

### 3.3 Iniciar com o sistema · Start on boot

```bash
sudo cp deploy/moldura.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now moldura
systemctl status moldura
journalctl -u moldura -f      # logs
```

### 3.4 Nome fácil na rede · Friendly network name

```bash
sudo hostnamectl set-hostname moldura
sudo systemctl restart avahi-daemon
```

Agora funciona `http://moldura.local:8080`. / Now `http://moldura.local:8080` works.

### 3.5 Notebook sempre ligado · Keep the laptop awake

```bash
# ignorar tampa fechada / ignore lid close
sudo sed -i 's/^#\?HandleLidSwitch=.*/HandleLidSwitch=ignore/; s/^#\?HandleLidSwitchExternalPower=.*/HandleLidSwitchExternalPower=ignore/' /etc/systemd/logind.conf
sudo systemctl restart systemd-logind
# nunca suspender / never suspend
sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
```

### 3.6 Segurança · Security

```bash
# firewall: só a porta da moldura (e SSH, se usar) / only the frame port (and SSH if used)
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 8080/tcp
sudo ufw allow from 192.168.0.0/16 to any port 22 proto tcp   # só se usar SSH / only if you use SSH
sudo ufw enable

# atualizações de segurança automáticas / automatic security updates
sudo dpkg-reconfigure -plow unattended-upgrades
```

Se usar SSH, use só chave (sem senha): em `/etc/ssh/sshd_config` coloque `PasswordAuthentication no` e reinicie o `ssh`.
If you use SSH, use keys only: set `PasswordAuthentication no` in `/etc/ssh/sshd_config` and restart `ssh`.

No roteador / On the router:
- **Reserva de DHCP** para o notebook (IP fixo), assim o link do iPad não muda. / **DHCP reservation** for the laptop so the iPad link doesn't change.
- **Desative UPnP** e confirme que não há redirecionamento de porta para a 8080. / **Disable UPnP** and check there's no port forward to 8080.

O servidor já recusa qualquer acesso que não venha da rede local. / The server already refuses anything not coming from the local network.

---

## 4. Esqueci a senha · Forgot the password

No servidor / On the server:

```bash
cd /opt/moldura && sudo -u moldura MOLDURA_DATA=/var/lib/moldura npx tsx scripts/reset-password.ts
# no computador de testes / on the test computer:  npm run reset-password
```

Todas as sessões são encerradas. / All sessions are logged out.

---

## 5. Checklist no iPad · On-device checklist

Verificado pelo usuário no iPad (2026-12-09). / Checked by the user on the iPad (2026-12-09).

- [x] Abre pela Tela de Início em tela cheia / opens full-screen from the Home Screen
- [x] Fotos trocam com transição suave / photos cross-fade smoothly
- [x] Data e local legíveis / date and place readable
- [x] Girar o iPad muda o encaixe (e o filtro em "só as que combinam") / rotating changes the fit (and the "only matching" filter)
- [x] Fora do horário: relógio discreto ou tela preta / off hours: dim clock or black screen
- [x] Mudanças no painel aparecem em ~1 min / admin changes show up within ~1 min
- [x] Desligar e religar o servidor não trava a moldura / restarting the server doesn't break the frame
- [x] Roda a noite toda sem travar o Safari / runs overnight without Safari crashing

---

## 6. App do iPad (jailbreak) · iPad app (jailbroken)

Em vez do Safari, a moldura roda como app nativo, sem servidor nem rede: o computador envia as fotos por SSH.
Instead of Safari, the frame runs as a native app with no server or network: the computer sends the photos over SSH.

### 6.1 Downgrade + jailbreak (uma vez / once) — **apaga o iPad / erases the iPad**

1. Baixe o **Legacy-iOS-Kit** (github.com/LukeZGD/Legacy-iOS-Kit, já em / already in `../jailbreak-ipad/`) e rode `./restore.sh` no Mac, com o iPad no cabo.
   Download **Legacy-iOS-Kit** and run `./restore.sh` on the Mac with the iPad plugged in.
2. **Restore/Downgrade → iOS 8.4.1** (versão OTA ainda assinada para o iPad mini 1 / OTA version still signed for the iPad mini 1). Aceite a opção de jailbreak durante o restore. / Accept the jailbreak-during-restore option.
3. No iPad / On the iPad: Cydia → instale / install **OpenSSH** e / and **AppSync Unified** (repo `https://cydia.akemi.ai/`).
4. Troque as senhas padrão / change the default passwords (`alpine`), via SSH: `passwd` e / and `passwd mobile`.

### 6.2 SSH sem senha · Passwordless SSH

O OpenSSH antigo do iPad só fala ssh-rsa. Em `~/.ssh/config` no Mac:
The iPad's old OpenSSH only speaks ssh-rsa. In `~/.ssh/config` on the Mac:

```
Host moldura-ipad
  HostName 192.168.x.x          # IP do iPad (Ajustes → Wi-Fi → ⓘ) / the iPad's IP
  User root
  HostKeyAlgorithms +ssh-rsa
  PubkeyAcceptedAlgorithms +ssh-rsa
  # se recusar a conexão / if the connection is refused:
  # KexAlgorithms +diffie-hellman-group14-sha1,diffie-hellman-group1-sha1
```

```bash
ssh-keygen -t rsa -b 4096 -f ~/.ssh/moldura_ipad -N ''      # chave RSA (o iPad não entende ed25519 / the iPad doesn't know ed25519)
echo '  IdentityFile ~/.ssh/moldura_ipad' >> ~/.ssh/config    # (dentro do bloco acima / inside the block above)
ssh moldura-ipad 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys' < ~/.ssh/moldura_ipad.pub
```

### 6.3 Compilar e instalar · Build and install

Ferramentas (uma vez) / Tools (once): `brew install ldid dpkg make xz`, Theos em / in `../jailbreak-ipad/theos` com o SDK `iPhoneOS10.3.sdk`
e o `ld64` do cctools-port (compilado com o libtapi da Apple) em / and cctools-port's `ld64` (built with Apple's libtapi) in `../jailbreak-ipad/theos/toolchain/cctools`.
O SDK precisa de um pequeno ajuste, descrito no topo do `ipad/Makefile`. / The SDK needs one small patch, described at the top of `ipad/Makefile`.

```bash
npm run ipad:build                                   # → ipad/packages/com.actulio.moldura_*.deb
scp ipad/packages/com.actulio.moldura_*.deb moldura-ipad:/tmp/moldura.deb
ssh moldura-ipad 'dpkg -i /tmp/moldura.deb && rm /tmp/moldura.deb'
npm run ipad:sync                                    # envia fotos + ajustes / sends photos + settings
```

Abra **Moldura** na Tela de Início. / Open **Moldura** from the Home Screen.

### 6.4 Atualizar fotos · Updating photos

1. Mude coleções/fotos/ajustes no painel (`npm start` → `/admin`) como antes. / Change collections/photos/settings in the admin page as before.
2. `npm run ipad:sync` — o iPad mostra as mudanças em até 1 minuto. / the iPad picks them up within a minute.

Opções / Options: `-- --host 192.168.x.x` (sem o `~/.ssh/config` / without it), `-- --debug` (painel de status / status panel), `-- --dry-run`.
O servidor não precisa estar rodando. / The server doesn't need to be running.

Ajustes só do app (painel → Ajustes → App do iPad) / App-only settings (admin → Settings → iPad app):
**travar a tela** (retrato/paisagem) / **lock the screen** (portrait/landscape) e / and **diminuir o brilho fora do horário** / **dim the backlight outside the hours**.

### 6.5 Problemas · Troubleshooting

- Ícone não aparece / icon missing: `ssh moldura-ipad 'su mobile -c uicache'`.
- "Nenhuma foto ainda" / "No photos yet": rode / run `npm run ipad:sync`; confira / check `ssh moldura-ipad ls /var/mobile/Media/Moldura`.
- Desinstalar / uninstall: `ssh moldura-ipad 'dpkg -r com.actulio.moldura'` (as fotos ficam / the photos stay in `/var/mobile/Media/Moldura`).
