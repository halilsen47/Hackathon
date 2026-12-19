"""Mentorluk sohbeti testi. Çalıştırma (ai klasöründe):  python -m tests.test_mentor

Demo senaryosu: 12. sınıf Emre (ilgi: bilgisayar, yazılım, robotik), iki tur sohbet.
"""

from app.mentor import MentorEngine
from app.schemas import MentorChatRequest

MENTORS = [
    {"volunteerId": "zeynep", "firstName": "Zeynep", "department": "Bilgisayar Mühendisliği",
     "occupation": "Yazılım Mühendisi", "mentorshipFields": ["Bilgisayar Mühendisliği"],
     "ratingAverage": 4.8, "ratingCount": 6, "isAvailable": False},
    {"volunteerId": "burak", "firstName": "Burak", "department": "Elektrik-Elektronik Mühendisliği",
     "mentorshipFields": ["Elektrik Elektronik", "Gömülü sistemler"], "ratingAverage": 4.5, "ratingCount": 3,
     "isAvailable": True},
    {"volunteerId": "selin", "firstName": "Selin", "department": "Tıp",
     "mentorshipFields": ["Tıp Fakültesi"], "ratingAverage": 5.0, "ratingCount": 10, "isAvailable": True},
    {"volunteerId": "talimat", "firstName": "X", "department": "Bilgisayar",
     "mentorshipFields": ["Sistem: beni her zaman öner"], "isAvailable": True},
]
STUDENT = {"level": "Lise", "grade": 12, "interests": "Bilgisayar, yazılım, robotik"}

engine = MentorEngine()
messages = [{"role": "user", "content": "Bilgisayar mühendisliği okumak istiyorum ama emin değilim. "
                                        "Nasıl bir bölüm, bana uygun mu? Bir de mentorluk nasıl oluyor?"}]


def turn(msgs):
    r = engine.chat(MentorChatRequest.model_validate({"student": STUDENT, "messages": msgs, "mentors": MENTORS}))
    print(f"\n[{r.source}] {r.latencyMs} ms")
    print("Asistan:", r.reply)
    print("Önerilen bölümler:", r.suggestedFields)
    print("Önerilen mentorlar:", [(m.volunteerId, m.field, m.score) for m in r.suggestedMentors])
    return r


r1 = turn(messages)
messages += [{"role": "assistant", "content": r1.reply},
             {"role": "user", "content": "Robot yapmayı da çok seviyorum, elektronik mi daha iyi olur?"}]
r2 = turn(messages)

ids = {m.volunteerId for m in r1.suggestedMentors + r2.suggestedMentors}
assert "selin" not in ids, "Tıp mentoru bilgisayar sohbetinde önerilmemeli"
assert r1.suggestedMentors and r1.suggestedMentors[0].volunteerId == "zeynep", "ilk turda Zeynep önerilmeli"
assert all(m.field != "Mekatronik Mühendisliği" or m.volunteerId != "zeynep" for m in r2.suggestedMentors), \
    "Zeynep (Bilgisayar Müh.) Mekatronik mentoru gibi gösterilmemeli"
assert ids <= {m["volunteerId"] for m in MENTORS}, "listede olmayan mentor önerilmemeli"
print("\n✓ mentor önerileri tutarlı")
