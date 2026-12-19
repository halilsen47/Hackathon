"""Ortak test soruları."""

# (öğrenci sorusu, sınıf ya da None, beklenen konu kodu)
CASES = [
    ("3/4 + 2/5 işleminin sonucu kaçtır? paydaları nasıl eşitleyeceğimi bilmiyorum", 5, "O5-MAT-02"),
    ("-3/4 ile 5/6 rasyonel sayılarını çarpınca ne çıkar", 7, "O7-MAT-03"),
    ("√48 + √12 işleminin sonucu nedir", 8, "O8-MAT-03"),
    ("2 üzeri -3 kaça eşittir, negatif üs nasıl hesaplanır", 8, "O8-MAT-02"),
    ("x² - 5x + 6 = 0 denkleminin köklerini bulamıyorum", 10, "L10-MAT-04"),
    ("5 kişi arasından 3 kişilik bir ekip kaç farklı şekilde seçilir", 10, "L10-MAT-01"),
    ("f(x)=x³-3x fonksiyonunun maksimum noktası neresi", 12, "L12-MAT-03"),
    ("bir zar atıldığında asal sayı gelme olasılığı nedir", 8, "O8-MAT-05"),
    ("dik üçgende kenarlar 6 ve 8 ise hipotenüs kaç", 8, "O8-MAT-09"),
    ("ürün %20 indirimle 240 TL ise ilk fiyatı neydi", 7, "O7-MAT-06"),
    ("kaldıraçta yük ile kuvvet arasındaki ilişki nasıl", 8, "O8-FEN-05"),
    ("derin denizde basınç neden artar", 8, "O8-FEN-03"),
    ("seri bağlı iki direncin eşdeğer direnci nasıl bulunur", 10, "L10-FIZ-01"),
    ("mitoz ile mayoz arasındaki fark nedir", 10, "L10-BIY-01"),
    ("cümlede özneyi ve yüklemi nasıl bulurum", 8, "O8-TUR-02"),
    # backend duman testi (backend/tools/ai-smoke.ps1) soruları
    ("Rasyonel sayılarla toplama yaparken paydaları nasıl eşitlerim? -3/4 + 2/5 kaç eder?", 7, "O7-MAT-03"),
    ("Bir işi 3 işçi 12 günde bitiriyorsa 4 işçi kaç günde bitirir?", 7, "O7-MAT-05"),
    ("Bir ürünün fiyatı yüzde 20 indirimle 80 lira oldu, ilk fiyatı neydi?", 7, "O7-MAT-06"),
    ("x kare artı 3x fonksiyonunun x=2 noktasındaki eğimini nasıl bulurum?", 12, "L12-MAT-03"),
    ("log2 8 + log3 9 işleminin sonucu nedir, logaritma kurallarını anlamadım", 12, "L12-MAT-01"),
    ("Sürtünmesiz yüzeyde 5 kg kütleli cisme 20 N kuvvet uygulanırsa ivmesi ne olur?", 12, "L11-FIZ-01"),
]
