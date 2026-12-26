# Put the CRM on your Ubuntu server

Run the steps in order. "Laptop" is PowerShell on your PC; "Server" is an SSH session.

## 1. DNS
Where `aadhiraiinnovations.com` DNS is managed, replace the `crm` record (it points to
Vercel) with an **A record** to your server's IP, the same IP `support` uses.

## 2. Server: get the code
```bash
docker --version || curl -fsSL https://get.docker.com | sudo sh
sudo git clone -b chore/untrack-secrets https://github.com/manisubu3295/crm.git /opt/crm
sudo chown -R $USER /opt/crm && cd /opt/crm
```

## 3. Server: create `.env.production`
`nano .env.production`, then `chmod 600 .env.production`:
```
DB_PASSWORD=          # openssl rand -hex 24
JWT_SECRET=           # openssl rand -hex 32   (new, not the old one)
META_VERIFY_TOKEN=    # openssl rand -hex 16   (new)
META_APP_SECRET=      # after resetting it in Meta
META_ACCESS_TOKEN=    # new token from Meta
META_PHONE_NUMBER_ID=1279916608536170
META_WABA_ID=1316659010542007
META_API_VERSION=v25.0
CREDENTIAL_ENCRYPTION_KEY=   # copy from your laptop's .env
APP_PUBLIC_URL=https://crm.aadhiraiinnovations.com
CORS_ORIGINS=https://crm.aadhiraiinnovations.com
WHATSAPP_FORWARD_URL=        # the Callback URL currently shown in Meta (support system)
```
Put values only, without the `#` notes.

**The support system uses the same Meta app.** When you reset the app secret or token,
update them there too, or its WhatsApp stops working.

## 4. Laptop: export your data
Enter your local Postgres password when asked.
```powershell
& "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" -Fc --no-owner -h localhost -U postgres -f "$HOME\crm.dump" crmdb
scp "$HOME\crm.dump" youruser@your-server-ip:/opt/crm/
```

## 5. Server: import
```bash
cd /opt/crm
C="docker compose --env-file .env.production"
$C up -d db && sleep 20
$C exec -T db pg_restore -U crm --no-owner -d crm < crm.dump && rm crm.dump
```

## 6. Server: start, and change the admin password
```bash
$C up -d --build
curl http://127.0.0.1:3100/health        # expect {"ok":true,...}
read -s -p "New admin password: " NEWPW; echo; export NEWPW
$C exec -T -e NEWPW app node -e "const{Client}=require('pg'),b=require('bcryptjs');(async()=>{const c=new Client({connectionString:process.env.DATABASE_URL});await c.connect();const r=await c.query(\"UPDATE users SET password_hash=\$1 WHERE username='admin'\",[await b.hash(process.env.NEWPW,12)]);console.log('users updated:',r.rowCount);await c.end()})()"
unset NEWPW
```
Never go online with a default password, so do this before step 7.
Change any other weak passwords too.

## 7. Server: Nginx and HTTPS
`sudo nano /etc/nginx/sites-available/crm`:
```nginx
server {
    listen 80;
    server_name crm.aadhiraiinnovations.com;
    client_max_body_size 12m;
    location / {
        proxy_pass http://127.0.0.1:3100;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```
```bash
sudo ln -s /etc/nginx/sites-available/crm /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d crm.aadhiraiinnovations.com
```

## 8. Meta
1. WhatsApp → Production setup → Configure Webhooks. Note the current Callback URL first
   (it goes in `WHATSAPP_FORWARD_URL`).
2. Callback URL: `https://crm.aadhiraiinnovations.com/api/webhooks/whatsapp`
3. Verify token: your new `META_VERIFY_TOKEN`. Click **Verify and save**.
4. Fill in App settings → Basic, then publish the app.
5. Send a WhatsApp message to the business number. Check it appears in the CRM **and** the
   support system.

To undo, put the old Callback URL and its verify token back.

If the support system already sends automatic replies, leave the CRM chatbot off,
or customers get two answers.

## Another business
Deploy a second copy: its own folder, `.env.production`, port, domain and database.

## Updating later
```bash
cd /opt/crm && git pull && docker compose --env-file .env.production up -d --build
```

## Backups

The `backup` service writes `backups/crm-YYYY-MM-DD.dump` every day and keeps 14 days.
These sit on the same server, so copy them somewhere else regularly, for example from your PC:

    scp root@YOUR_SERVER:/var/www/crm/crm/backups/*.dump .

To restore into an empty database:

    docker compose --env-file .env.production exec -T db pg_restore -U crm -d crm --clean --if-exists < backups/crm-YYYY-MM-DD.dump
