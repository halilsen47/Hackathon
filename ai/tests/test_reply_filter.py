"""Cevap temizleme birim testleri. Ollama gerekmez.  Çalıştırma (ai klasöründe):  python -m tests.test_reply_filter"""

from app.reply_filter import SALARY_NOTE, clean_text, has_money

KNOWN = {"bilgisayar mühendisliği", "bilgisayar", "mühendisliği", "matematik", "matematik öğretmenliği", "tıp"}

CASES = [
    # (girdi, çıktıda OLMAMASI gerekenler, çıktıda OLMASI gerekenler)
    ("Türkçede okumaya zaman ayır. Dilersen **Ayşe** veya **Mehmet** ile görüşebilirsin. Ne dersin?",
     ["Ayşe", "Mehmet", "**"], ["okumaya zaman ayır", "Ne dersin?"]),
    ("Ayşe Hoca ile görüşebilirsin. Her gün 30 dakika paragraf çöz.",
     ["Ayşe"], ["30 dakika paragraf"]),
    ("Mehmet'le konuşabilirsin. Bilgisayar Mühendisliği yoğun matematik içerir.",
     ["Mehmet"], ["Bilgisayar Mühendisliği yoğun"]),
    ("Yeni mezunlar ayda 4000-6000 TL kazanabilir. Alan çok geniştir.",
     ["4000", "TL"], ["Alan çok geniştir.", SALARY_NOTE]),
    ("Ortalama maaş 35 bin civarındadır.", ["35"], [SALARY_NOTE]),
    ("Başlangıç ücreti 1.500 $ olabilir.", ["1.500"], [SALARY_NOTE]),
    # yanlış pozitif olmamalı: sıradan kelimeler, bölüm adları, para dışı sayılar
    ("Deniz derinliği arttıkça basınç artar. Umut verici bir alan.", [], ["Deniz derinliği", "Umut verici"]),
    ("**Bilgisayar Mühendisliği** 4 yıl sürer ve YKS'de SAY puanıyla alınır.", ["**"], ["4 yıl sürer"]),
    ("Haftada 3 gün 2 saat çalış. Tıp 6 yıl sürer.", [], ["3 gün 2 saat", "Tıp 6 yıl"]),
    ("İstanbul'da da İzmir'de de bölüm var.", [], ["İstanbul"]),
    ("- Her gün paragraf çöz\n- Haftada bir deneme çöz", ["- "], ["paragraf çöz", "deneme çöz"]),
    # ekran görüntüsündeki gerçek cevaplar
    ("Bilgisayar Mühendisliği mezunları maaşları, iş yerine ve deneyime göre değişir. Genellikle başlangıç "
     "maaşları 4000-6000 TL arasındadır. Ancak bu rakamlar zamanla artabilir. Dilersen, bu alanda "
     "çalışanlardan bilgi edinebilecek bir mentorümüz var: @Tuba. İstersen görüşebiliriz mi?",
     ["4000", "@Tuba", "Tuba", "görüşebiliriz"], [SALARY_NOTE]),
    ("Harika! @Tuba ile görüşmek için seni yönlendireyim. Lütfen bekley. Birlikte bu kararın daha kolaylaşacağını umuyorum.",
     ["Tuba", "yönlendireyim", "bekley"], ["umuyorum"]),
]

fail = 0
for text, banned, required in CASES:
    out = clean_text(text, mentor_names=["Zeynep", "Burak"], known_terms=KNOWN)
    bad = [b for b in banned if b in out] + [f"eksik:{r}" for r in required if r not in out]
    fail += bool(bad)
    print(("✗ " if bad else "✓ ") + out + (f"   <-- {bad}" if bad else ""))

# mentor adı (listeden) ve geçmiş temizliği (not eklenmez)
assert "Zeynep" not in clean_text("Zeynep ile görüş. Kod yazmayı seviyorsan uygun.", ["Zeynep"], KNOWN)
assert clean_text("Ayşe ile görüş.", [], KNOWN, add_notes=False) == ""
assert has_money("Maaşlar 20.000 lira civarında") and not has_money("2 yıl staj yapılır")

assert fail == 0, f"{fail} vaka başarısız"
print("\n✓ cevap temizleme testleri geçti")

from app.reply_filter import drop_mentor_talk  # noqa: E402

t = drop_mentor_talk("Fizik evreni anlamaya yarar. Dilersen bu alanda çalışan bir mentorda görüşebilirsin. "
                     "Fizik matematik ister. Sana bilgi verebilirler. Uzman bir mentorla konuşabilirsin.")
assert t == "Fizik evreni anlamaya yarar. Fizik matematik ister.", t
print("✓ modelin mentor cümleleri ayıklandı")
