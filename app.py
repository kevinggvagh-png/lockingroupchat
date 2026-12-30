import os, secrets, time
from datetime import date, timedelta
from urllib.parse import urlsplit
from flask import Flask, request, session, abort, redirect, jsonify
from flask_sqlalchemy import SQLAlchemy
from authlib.integrations.flask_client import OAuth
from sqlalchemy.exc import IntegrityError

app = Flask(__name__)
origin = os.getenv("APP_URL", "https://lockingroupchat.onrender.com").rstrip("/")
uri = os.environ["DATABASE_URL"]
if uri.startswith(("postgres:", "postgresql:")):
    uri = "postgresql+psycopg:" + uri.split(":", 1)[1]
app.config.update(
    SECRET_KEY=os.environ["SECRET_KEY"],
    SQLALCHEMY_DATABASE_URI=uri,
    SQLALCHEMY_ENGINE_OPTIONS={"pool_pre_ping": True},
    MAX_CONTENT_LENGTH=24000,
    SESSION_COOKIE_SECURE=origin.startswith("https:"),
    SESSION_COOKIE_SAMESITE="Lax",
    PERMANENT_SESSION_LIFETIME=timedelta(days=7),
    SESSION_REFRESH_EACH_REQUEST=False,
)
db = SQLAlchemy(app)
google = OAuth(app).register(
    "google",
    client_id=os.environ["GOOGLE_CLIENT_ID"],
    client_secret=os.environ["GOOGLE_CLIENT_SECRET"],
    server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
    client_kwargs={"scope": "openid email profile", "code_challenge_method": "S256"},
)


class Student(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    subject = db.Column(db.String(255), unique=True)
    name = db.Column(db.String(80))
    minute = db.Column(db.Integer, default=0)
    actions = db.Column(db.Integer, default=0)
    joins = db.Column(db.Integer, default=0)


class Room(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(60))
    owner = db.Column(db.Integer)
    code = db.Column(db.String(8), unique=True)
    version = db.Column(db.Integer, default=1)
    goal = db.Column(db.Text, default="")
    until = db.Column(db.BigInteger, default=0)
    mode = db.Column(db.String(20), default="Focus")


class Member(db.Model):
    room = db.Column(db.Integer, primary_key=True)
    student = db.Column(db.Integer, primary_key=True)
    personal = db.Column(db.JSON, default=dict)


class Item(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    room = db.Column(db.Integer, index=True)
    author = db.Column(db.Integer)
    kind = db.Column(db.String(20))
    body = db.Column(db.Text)
    extra = db.Column(db.Text)
    stamp = db.Column(db.BigInteger)
    done = db.Column(db.Boolean, default=False)
    pinned = db.Column(db.Boolean, default=False)
    votes = db.Column(db.JSON, default=dict)
    parent = db.Column(db.Integer)
    edited = db.Column(db.Boolean, default=False)
    __table_args__ = (db.Index("room_kind_id", "room", "kind", "id"),)


@app.cli.command("init-db")
def init_db():
    db.create_all()


@app.after_request
def headers(res):
    res.headers.update(
        {
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
            "X-Content-Type-Options": "nosniff",
        }
    )
    return res


@app.get("/")
def home():
    return app.send_static_file("index.html")


@app.get("/health")
def health():
    # Render probes must allow the free database to sleep.
    return "ok"


@app.get("/login")
def login():
    return google.authorize_redirect(origin + "/auth/callback", prompt="select_account")


@app.get("/auth/callback")
def callback():
    try:
        claims = google.authorize_access_token()["userinfo"]
        if not claims.get("email_verified") or not claims.get("sub"):
            raise ValueError
    except Exception:
        return redirect("/?login=failed")
    subject = claims["sub"]
    u = Student.query.filter_by(subject=subject).first()
    if not u:
        u = Student(subject=subject)
        db.session.add(u)
    u.name = (claims.get("name") or "Student")[:80]
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        u = Student.query.filter_by(subject=subject).one()
    session.clear()
    session.permanent = True
    session["uid"] = u.id
    return redirect("/")


def code():
    return "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(8))


def require(condition, status=400):
    if not condition:
        abort(status)


def integer(n):
    require(type(n) is int and 0 < n < 2147483647)
    return n


def clean(d, k, n, optional=False):
    value = d.get(k, "")
    require(isinstance(value, str) and len(value) <= n and chr(0) not in value)
    require(optional or value.strip())
    return value.strip()


def access(rid, lock=False):
    query = Room.query.filter_by(id=rid)
    room = (query.with_for_update() if lock else query).first()
    member = db.session.get(Member, (rid, session["uid"]))
    require(room and member, 403)
    return room, member


@app.before_request
def guard():
    if request.method == "POST":
        require(request.headers.get("Origin") == origin and request.is_json, 403)
    if request.path.startswith("/api/"):
        require(session.get("uid"), 401)


@app.get("/api/me")
def me():
    uid = session["uid"]
    u = db.session.get(Student, uid)
    require(u, 401)
    rooms = (
        Room.query.join(Member, Member.room == Room.id)
        .filter(Member.student == uid)
        .order_by(Room.id.desc())
    )
    return dict(
        id=uid,
        name=u.name,
        rooms=[dict(id=r.id, title=r.title, host=r.owner == uid) for r in rooms],
    )


@app.get("/api/room/<int:rid>")
def read(rid):
    r, m = access(rid)
    if request.args.get("v") == str(r.version):
        return "", 204
    kind = request.args.get("kind", "chat")
    query = Item.query.filter_by(room=rid)
    if kind == "saved":
        query = query.filter(
            Item.id.in_([int(k) for k, v in m.personal.items() if v.get("saved")])
        )
    elif kind == "pins":
        query = query.filter(Item.pinned.is_(True))
    elif kind != "all":
        query = query.filter(Item.kind == kind)
    text = request.args.get("q", "").strip()[:100]
    if text:
        query = query.filter(Item.body.icontains(text, autoescape=True))
    before = request.args.get("before", type=int)
    if before and 0 < before < 2147483647:
        query = query.filter(Item.id < before)
    items = query.order_by(Item.id.desc()).limit(61).all()
    names = dict(
        db.session.query(Student.id, Student.name)
        .join(Member, Member.student == Student.id)
        .filter(Member.room == rid)
        .all()
    )
    people = names.copy()
    parents = {
        p.id: p
        for p in Item.query.filter(
            Item.room == rid, Item.id.in_([i.parent for i in items if i.parent])
        ).all()
    }
    missing = {i.author for i in items} - names.keys()
    if missing:
        names.update(
            db.session.query(Student.id, Student.name)
            .filter(Student.id.in_(missing))
            .all()
        )
    rows = []
    for i in items[:60]:
        row = {
            k: getattr(i, k)
            for k in "id author kind body extra stamp done pinned edited".split()
        }
        row.update(
            name=names.get(i.author, "Student"),
            personal=m.personal.get(str(i.id), {}),
            quote=parents[i.parent].body[:120] if i.parent in parents else None,
            yes=list(i.votes.values()).count("yes"),
            no=list(i.votes.values()).count("no"),
            vote=i.votes.get(str(m.student)),
        )
        rows.append(row)
    return jsonify(
        title=r.title,
        owner=r.owner,
        code=r.code if r.owner == m.student else None,
        version=r.version,
        goal=r.goal,
        until=r.until,
        mode=r.mode,
        now=int(time.time()),
        members=people,
        rows=rows,
        more=len(items) > 60,
    )


@app.post("/api/action")
def act():
    d = request.get_json()
    require(isinstance(d, dict))
    a = clean(d, "action", 20)
    if a == "logout":
        session.clear()
        return {}
    uid = session["uid"]
    u = Student.query.filter_by(id=uid).with_for_update().first()
    require(u, 401)
    now = int(time.time())
    if u.minute != now // 60:
        u.minute, u.actions, u.joins = now // 60, 0, 0
    u.actions += 1
    if a in ("join", "create"):
        u.joins += 1
    limited = u.actions > 90 or u.joins > 12
    db.session.commit()
    require(not limited, 429)
    if a in ("join", "create"):
        if a == "create":
            r = Room(title=clean(d, "title", 60), owner=uid, code=code())
            db.session.add(r)
            db.session.flush()
        else:
            r = (
                Room.query.filter_by(code=clean(d, "code", 12).upper().replace("-", ""))
                .with_for_update()
                .first()
            )
            require(r, 404)
        if not db.session.get(Member, (r.id, uid)):
            db.session.add(Member(room=r.id, student=uid))
            r.version += 1
        rid = r.id
    else:
        rid = integer(d.get("room"))
        r, m = access(rid, True)
        host = r.owner == uid
        r.version += 1
        if a == "leave":
            require(not host, 403)
            db.session.delete(m)
        elif a in ("rotate", "remove", "close", "goal", "timer"):
            require(host, 403)
            if a == "close":
                Item.query.filter_by(room=rid).delete()
                Member.query.filter_by(room=rid).delete()
                db.session.delete(r)
            elif a == "goal":
                r.goal = clean(d, "body", 180, True)
            elif a == "timer":
                minutes = d.get("minutes")
                require(minutes in [0, 5, 25, 50])
                r.until = now + minutes * 60 if minutes else 0
                r.mode = "Break" if minutes == 5 else "Focus"
            else:
                r.code = code()
                if a == "remove":
                    target = integer(d.get("target"))
                    require(target != uid)
                    Member.query.filter_by(room=rid, student=target).delete()
        elif a == "add":
            kind = clean(d, "kind", 20)
            require(
                kind in ("chat", "task", "note", "card", "link", "question", "poll")
            )
            body = clean(d, "body", 4000)
            extra = clean(d, "extra", 1500, True)
            if kind == "link":
                try:
                    url = urlsplit(extra)
                    require(url.scheme == "https" and url.hostname and not url.username)
                except ValueError:
                    abort(400)
            if kind == "task" and extra:
                try:
                    date.fromisoformat(extra)
                except ValueError:
                    abort(400)
            if kind == "card":
                require(extra)
            parent = d.get("parent")
            if parent:
                require(Item.query.filter_by(room=rid, id=integer(parent)).first())
            db.session.add(
                Item(
                    room=rid,
                    author=uid,
                    kind=kind,
                    body=body,
                    extra=extra,
                    stamp=now,
                    parent=parent or None,
                )
            )
        else:
            i = Item.query.filter_by(id=integer(d.get("id")), room=rid).first()
            require(i, 404)
            key = str(i.id)
            if a == "delete":
                require(host or uid == i.author, 403)
                db.session.delete(i)
            elif a == "edit":
                require(uid == i.author, 403)
                i.body = clean(d, "body", 4000)
                i.edited = True
                if i.kind == "poll":
                    i.votes = {}
            elif a == "pin":
                require(host, 403)
                i.pinned = not i.pinned
            elif a == "done":
                require(i.kind in ("task", "question"))
                i.done = not i.done
            elif a == "vote":
                require(i.kind == "poll" and d.get("choice") in ("yes", "no"))
                i.votes = {**i.votes, str(uid): d["choice"]}
            elif a in ("save", "review"):
                state = dict(m.personal.get(key, {}))
                if a == "save":
                    state["saved"] = not state.get("saved")
                else:
                    require(i.kind == "card")
                    level = min(5, state.get("level", 0) + 1) if d.get("known") else 0
                    state.update(
                        level=level,
                        due=now + [60, 86400, 259200, 604800, 1209600, 2592000][level],
                    )
                m.personal = {**m.personal, key: state}
            else:
                abort(400)
    db.session.commit()
    return dict(room=rid)
