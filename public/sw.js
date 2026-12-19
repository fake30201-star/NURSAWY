// Service Worker مؤقت بيلغي نفسه.
//
// السبب: النسخة القديمة (nursawy-cache-v2) كانت "النت الأول" وبتعمل cache.put لأي رد 200،
// وكانت بترجع caches.match() من غير أي بديل. النتيجة إن طلب واحد بيفشل (أو ملف مش موجود)
// كان بيرجع استجابة فاضية، فالصفحة تفضل سودة من غير أي رسالة، وأحيانًا الحالة دي كانت
// تتخزن في الكاش وتفضل مع الأجهزة.
//
// الملف ده بيفضل موجود بنفس الاسم عشان الأجهزة اللي عندها النسخة القديمة تستلمه في أول زيارة،
// يشيل الكاش كله، ويلغي تسجيل نفسه. مفيش أي تخزين مؤقت هنا ومفيش أي اعتراض لطلبات.
// مفيش نسخة جديدة بتخزّن لحد ما نبني واحدة صح.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      } catch (err) {
        console.warn('تعذر مسح الكاش القديم:', err);
      }
      try {
        await self.registration.unregister();
      } catch (err) {
        console.warn('تعذر إلغاء تسجيل الـ Service Worker:', err);
      }
    })()
  );
});
