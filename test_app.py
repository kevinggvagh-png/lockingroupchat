import os, unittest

os.environ.update(
    SECRET_KEY="test-only",
    DATABASE_URL="sqlite://",
    GOOGLE_CLIENT_ID="test",
    GOOGLE_CLIENT_SECRET="test",
    APP_URL="http://localhost",
)
from app import app, db, Student

app.testing = True


def client(uid):
    c = app.test_client()
    with c.session_transaction() as s:
        s["uid"] = uid
    return c


def seed():
    with app.app_context():
        db.create_all()
        db.session.add_all(
            Student(subject=str(i), name=n)
            for i, n in enumerate(["Ada", "Riya", "Kai"])
        )
        db.session.commit()


class Study(unittest.TestCase):
    def test_flow(self):
        seed()
        host, peer, other = map(client, [1, 2, 3])

        def post(c, a, status=200, **args):
            res = c.post(
                "/api/action",
                json=dict(action=a, room=1, **args),
                headers={"Origin": "http://localhost"},
            )
            self.assertEqual(res.status_code, status)
            return res.json

        def read(c, kind="chat"):
            return c.get("/api/room/1?kind=" + kind).json

        self.assertEqual(app.test_client().get("/api/me").status_code, 401)
        self.assertEqual(host.post("/api/action", json={}).status_code, 403)
        post(host, "create", title="Room")
        code = read(host)["code"]
        self.assertEqual(peer.get("/api/room/1").status_code, 403)
        post(peer, "join", code=code)
        self.assertFalse(read(peer)["code"])
        post(peer, "rotate", 403)
        post(host, "rotate")
        post(other, "join", 404, code=code)
        post(host, "timer", minutes=25)
        self.assertGreater(read(peer)["until"], read(peer)["now"])
        post(host, "goal", body="Learn")
        for idx, kind in enumerate("chat task note link poll question card".split(), 1):
            post(
                peer,
                "add",
                kind=kind,
                body="Read",
                extra={
                    "link": "https://example.org",
                    "task": "2027-04-01",
                    "card": "Answer",
                }.get(kind, ""),
            )
            self.assertEqual(read(host, kind)["rows"][0]["id"], idx)
        post(host, "edit", 403, id=1, body="No")
        post(peer, "edit", id=1, body="Hi")
        post(host, "add", kind="chat", body="Hey", parent=1)
        self.assertEqual(read(peer)["rows"][0]["quote"], "Hi")
        post(host, "pin", id=3)
        post(peer, "save", id=3)
        self.assertFalse(read(host, "saved")["rows"])
        self.assertTrue(read(peer, "pins")["rows"][0]["personal"]["saved"])
        post(peer, "review", id=7, known=True)
        self.assertFalse(read(host, "card")["rows"][0]["personal"])
        post(peer, "vote", id=5, choice="yes")
        post(peer, "vote", id=5, choice="no")
        self.assertEqual(read(host, "poll")["rows"][0]["no"], 1)
        post(host, "done", id=2)
        post(peer, "done", id=6)
        post(host, "add", 400, kind="link", body="bad", extra="javascript:alert(1)")
        post(host, "remove", target=2)
        post(peer, "delete", 403, id=1)
        post(host, "close")
        self.assertFalse(host.get("/api/me").json["rooms"])


if __name__ == "__main__":
    unittest.main()
