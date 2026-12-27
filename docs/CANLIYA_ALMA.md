# Canlıya alma (Railway) — telefonda sürekli açık demo

Uygulama tek konteyner (Next.js + SQLite). Railway projedeki `Dockerfile`'ı kendisi bulur.
Veritabanı ve fotoğraflar `/app/data` altına yazılır; bu yüzden **kalıcı disk (Volume) şarttır**,
yoksa her yeniden başlatmada veriler silinir.

## 1. Servisi oluştur
1. railway.com → **New Project** → **Deploy from GitHub repo** → `komsudan`.
2. İlk derleme başlar; değişkenler girilmeden açılmaz, sorun değil.

## 2. Disk ekle
Servise sağ tık (ya da sayfadaki **+ / Volume**) → **Add Volume** → Mount path: **`/app/data`**

## 3. Değişkenler (Service → Variables → Raw Editor'a yapıştır)
```
JWT_SECRET=<en az 32 karakter rastgele; Mac'te: openssl rand -hex 32>
PORT=3000
DEMO_SEED=1
OTP_ECHO=1
PICKUP_EARLY_MINUTES=1440
```
- `DEMO_SEED=1`: disk boşken ilk açılışta demo hesapları ve siparişleri yüklenir (sonraki açılışlarda dokunmaz).
- `OTP_ECHO=1`: gerçek SMS sağlayıcısı yok; giriş kodu ekranda görünür. **Bu adresi herkese açık paylaşma.**
- `PICKUP_EARLY_MINUTES=1440`: kapı kontrolü alım saatini beklemeden yapılabilir (demo için).
- İsteğe bağlı bildirim (push): `npx web-push generate-vapid-keys` çıktısını `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` olarak ekle.

## 4. Adres al
Service → **Settings → Networking → Generate Domain** → port sorarsa **3000**.
Örnek: `https://komsudan-production.up.railway.app`

## 5. Telefonda
Adresi Safari/Chrome'da aç → **Paylaş → Ana Ekrana Ekle**. Demo hesapları README'deki gibi
(müşteri 5321100090, Elif 5321100001, hizmet admini 5321100099, süper admin 5321100098).

## Bilinmesi gerekenler
- `main`'e her commit gelince Railway yeniden derler ve yayınlar (birkaç dakika). Veriler diskte kalır.
- Canlı sunucu production modunda: kazanç bakiyeye **24 saatte** geçer. 60 sn'lik canlı demo için bilgisayarda `npm run dev`.
- Demo verisini sıfırlamak: Volume'ü silip yeniden ekle (ya da Railway'de volume'ü temizle) ve servisi yeniden başlat; `DEMO_SEED=1` yeniden yükler.
- Sorun olursa: Service → **Deployments → View Logs**. "JWT_SECRET" hatası değişken eksik demektir.
