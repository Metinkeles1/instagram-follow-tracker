# Takip Defteri

> Repo adı: `instagram-follow-tracker` (uygulamanın görünen adı Türkçe kalır).

Instagram'da seni geri takip etmeyenleri, takip isteğini bekletenleri ve takibi bırakanları gösteren web uygulaması. Şifre istemez; Instagram'ın resmi veri dışa aktarma dosyasını tarayıcında okur.

## Neler gösterir

- Geri takip etmeyenler
- Gönderdiğin takip isteğini bekletenler ve ne kadardır beklettikleri
- İki dosya arasında takibi bırakanlar ve yeni takipçiler
- Senin geri takip etmediklerin, karşılıklı takipler, sana gelen istekler, yakın zamanda bıraktıkların

Listelerde arama, süreye göre süzme, sıralama, kopyalama ve CSV indirme var. "Hallettim" bir kişinin üstünü çizer, "Gizle" geri takip beklemediğin hesapları listelerden çıkarır.

## Kullanım

1. `index.html` dosyasını tarayıcıda aç. Kurulum gerekmez.
2. Instagram'da Hesaplar Merkezi > Bilgilerin ve izinlerin > Bilgilerini dışa aktar yolunu izle. "Takipçiler ve takip edilenler", "Tüm zamanlar" ve "JSON" seç.
3. Gelen ZIP'i açmadan sayfaya bırak.

## Gizlilik

Sayfanın güvenlik ilkesi (`connect-src 'none'`) arka planda dışarıya bağlantı açmasını engeller. Listeler yalnızca tarayıcının yerel deposunda durur; "Verilerimi sil" hepsini kaldırır.

## Sınırlar

- Liste anlık değildir, dosyanın hazırlandığı günü gösterir.
- Kullanıcı adını değiştiren ya da hesabını donduran kişiler "Takibi bırakanlar"da görünebilir.
- Uygulama senin yerine takipten çıkmaz ya da istek geri çekmez; isme tıklayınca profil açılır.

## Geliştirme

Bağımlılık yok. Testler: `node --test tests/app.test.js`

Yazı tipleri: Bricolage Grotesque ve Hanken Grotesk (SIL Open Font License).

Instagram veya Meta ile bağlantılı değildir.
