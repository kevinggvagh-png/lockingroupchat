import { createClient } from "@supabase/supabase-js";
("use strict");
const $ = (id) => document.getElementById(id);
const feed = $("feed"),
  sheet = $("sheet"),
  content = $("content");
const sections = {
  chat: "Chat",
  task: "Tasks",
  note: "Notes",
  card: "Flashcards",
  question: "Q&A",
  poll: "Polls",
  link: "Library",
  pins: "Pinned",
  saved: "Saved",
  all: "All",
};
const hints = {
  chat: "Send a message to start the conversation.",
  task: "Add a task and an optional deadline.",
  note: "Collect the key points from your session.",
  card: "Add a question and answer. Try recalling it before revealing the answer.",
  question: "Post a question and reply with a solution.",
  poll: "Ask your group a yes or no question.",
  link: "Save an HTTPS link for your group.",
  pins: "The host can pin items from the ••• menu.",
  saved: "Save an item from the ••• menu. Only you see this list.",
  all: "Activity from every section appears here.",
};
let user,
  rid = 0,
  room,
  kind = "chat",
  version = 0,
  epoch = 0,
  parent = null,
  offset = 0,
  before = 0,
  pages = [],
  pending = false,
  timer,
  toastTimer;
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function button(label, fn, cls) {
  const b = el("button", label, cls);
  b.type = "button";
  b.onclick = fn;
  return b;
}
const shapes = {
  chat: "M6 18 3 21V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H6Z M8 9h8M8 13h5",
  task: "M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10M8 11l4 4 9-10",
  note: "M4 4a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v11l-6 6H5a1 1 0 0 1-1-1ZM14 21v-6h6M8 8h8M8 12h4",
  card: "m3 6 13-3 1 3M4 9h16v12H4zM9 15h6",
  question:
    "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17h.01",
  poll: "M4 20V9M12 20V4M20 20v-7",
  link: "M12 6 16 4l5 1v15l-5-1-4 2-5-2-4 1V5l4-1 5 2v15",
  pins: "M9 4h10m-2 0v7l3 4H6l3-4V4m4 11v6",
  saved: "M5 21V5q0-2 2-2h10q2 0 2 2v16l-7-5Z",
  all: "M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z",
  back: "m14 5-7 7 7 7",
  send: "M12 20V4M5 11l7-7 7 7",
  light:
    "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5M18.5 18.5 20 20M4 20l1.5-1.5M20 4l-1.5 1.5",
  dark: "M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z",
};
function icon(key) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [attr, val] of Object.entries({
    class: "icon",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.8",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  }))
    svg.setAttribute(attr, val);
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", shapes[key]);
  svg.append(path);
  return svg;
}
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  document.querySelector("meta[name=theme-color]").content =
    t === "dark" ? "#131424" : "#f3f2f9";
  document.querySelectorAll(".theme").forEach((b) => {
    const next = t === "dark" ? "light" : "dark";
    b.replaceChildren(icon(next));
    b.title = "Use " + next + " mode";
    b.setAttribute("aria-label", b.title);
    b.onclick = () => {
      localStorage.setItem("lockin-theme", next);
      setTheme(next);
    };
  });
}
setTheme(
  localStorage.getItem("lockin-theme") ||
    (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"),
);
$("back").replaceChildren(icon("back"));
$("compose").querySelector("button").replaceChildren(icon("send"));
$("jump").prepend(icon("all"));
$("jump").onclick = () => {
  const grid = el("div", null, "picker");
  for (const [key, label] of Object.entries(sections)) {
    const b = button(
      label,
      () => {
        sheet.close();
        select(key);
      },
      key === kind ? "primary" : "",
    );
    b.prepend(icon(key));
    grid.append(b);
  }
  modal("Study tools", grid);
};
function growInput() {
  const m = $("message");
  m.style.height = "auto";
  m.style.height = Math.min(140, m.scrollHeight + 2) + "px";
}
$("message").addEventListener("input", growInput);

function say(text) {
  if (sheet.open) {
    $("error").textContent = text;
    return;
  }
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 3600);
}
function modal(title, ...nodes) {
  $("heading").textContent = title;
  $("error").textContent = "";
  content.replaceChildren(...nodes);
  if (!sheet.open) sheet.showModal();
  content.querySelector("input,textarea")?.focus();
}
$("close").onclick = () => sheet.close();
$("privacy").onclick = () =>
  modal(
    "Privacy & data",
    el(
      "p",
      "Your browser converts your email into a consistent sign-in ID. Registration does not verify inbox ownership. When you request a password reset, the account email goes to our server and, if configured, Brevo for delivery. Only use an address you own. Never reuse another account’s password. Lock In stores your display name, room activity and study progress. Supabase stores your login session in this browser. Sign out on shared devices.",
    ),
    el(
      "p",
      "Anyone with a current code and a Lock In account can join and read room history. Messages are stored on the server and are not end-to-end encrypted. Keep codes private. Delete your posts before leaving if you want them removed. Hosts can delete entire rooms.",
    ),
  );
function form(title, label, fields, submit) {
  const f = el("form");
  const inputs = fields.map(
    ([name, max, value = "", type = "text", optional = false]) => {
      const i = el(type === "long" ? "textarea" : "input");
      if (type === "long") i.rows = 4;
      else i.type = type;
      i.placeholder = name;
      i.required = !optional;
      i.maxLength = max;
      i.value = value;
      const l = el("label", name);
      l.append(i);
      f.append(l);
      return i;
    },
  );
  const ok = el("button", label, "primary");
  f.append(ok);
  f.onsubmit = async (e) => {
    e.preventDefault();
    ok.disabled = true;
    try {
      await submit(...inputs.map((i) => i.value.trim()));
    } finally {
      ok.disabled = false;
    }
  };
  modal(title, f);
}
const client = createClient(PROJECT_URL, PUBLIC_KEY, {
  auth: { flowType: "pkce" },
});
let active = false,
  signedIn = false,
  channel,
  rerun = false;
function updateRoom() {
  if (!rid || document.hidden) return;
  if (pending) {
    rerun = true;
    return;
  }
  refresh();
}
async function request(path, data) {
  if (data?.action === "logout") {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) throw error;
    return {};
  }
  const input =
    data ||
    (path === "me"
      ? { action: "me" }
      : {
          action: "read",
          room: rid,
          ...Object.fromEntries(new URLSearchParams(path.split("?")[1])),
        });
  const { data: result, error } = await client.rpc("lockin_request", {
    d: input,
  });
  if (error)
    throw Error("Could not sync. Check your connection and Supabase setup.");
  if (result?.error) {
    const messages = {
      401: "Sign in to Lock In.",
      400: "Check your entries and try again.",
      403: "Access denied. Check your membership.",
      404: "Room code or item not found.",
      429: "Too many attempts. Try again in a minute.",
    };
    throw Error(messages[result.error] || "Request failed");
  }
  return result;
}
let creating = true;
function chooseMode(create) {
  creating = create;
  $("newAccount").setAttribute("aria-pressed", String(create));
  $("existingAccount").setAttribute("aria-pressed", String(!create));
  $("nameField").hidden = $("displayName").disabled = !create;
  $("password").autocomplete = create ? "new-password" : "current-password";
  $("authNote").hidden = !create;
  $("authError").textContent = "";
  $("submitAuth").textContent = create ? "Create account" : "Sign in";
}
$("newAccount").onclick = () => chooseMode(true);
$("existingAccount").onclick = () => chooseMode(false);
$("reveal").onclick = () => {
  const visible = $("password").type === "text";
  $("password").type = visible ? "password" : "text";
  $("reveal").textContent = visible ? "Show" : "Hide";
};
$("authForm").onsubmit = async (e) => {
  e.preventDefault();
  if ($("submitAuth").disabled) return;
  const email = $("email").value.trim().toLowerCase();
  const password = $("password").value;
  const name = $("displayName").value.trim();
  const encoder = new TextEncoder();
  const create = creating;
  $("authError").textContent = "";
  const busy = (b) => {
    for (const id of ["newAccount", "existingAccount", "submitAuth"])
      $(id).disabled = b;
  };
  busy(true);
  $("submitAuth").textContent = create ? "Creating account…" : "Signing in…";
  try {
    if (encoder.encode(password).length > 72)
      throw Error("Use a shorter password. The limit is 72 bytes.");
    if (create && (!name || name.includes("@")))
      throw Error("Use a display name instead of an email address.");
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(email));
    const login = Array.from(new Uint8Array(digest).slice(0, 24), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("");
    if (create) {
      const response = await fetch(PROJECT_URL + "/functions/v1/register", {
        method: "POST",
        headers: { apikey: PUBLIC_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ login, password, name }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw Error(result.message || "Registration failed. Please try again.");
      }
    }
    const { error } = await client.auth.signInWithPassword({
      email: login + "@accounts.invalid",
      password,
    });
    if (error)
      throw Error(
        error.status === 429
          ? "Too many attempts. Try again in a few minutes."
          : create
            ? "Account created. Please select Sign in and try again."
            : "Check your email and password and try again.",
      );
    $("authForm").reset();
    $("password").type = "password";
    $("reveal").textContent = "Show";
    chooseMode(false);
  } catch (err) {
    $("authError").textContent =
      err instanceof TypeError
        ? "Could not connect. Check your network and retry."
        : err.message;
  } finally {
    busy(false);
    $("submitAuth").textContent = creating ? "Create account" : "Sign in";
  }
};
function start() {
  client.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || (!session && event === "INITIAL_SESSION")) {
      if (event === "SIGNED_OUT") {
        sessionStorage.clear();
        user = null;
        parent = null;
        $("message").value = "";
        $("authForm").reset();
        chooseMode(false);
      }
      if (channel) client.removeChannel(channel);
      channel = null;
      active = false;
      signedIn = false;
      epoch++;
      rid = 0;
      room = null;
      sheet.close();
      feed.replaceChildren();
      $("rooms").replaceChildren();
      $("study").hidden = $("home").hidden = true;
      $("welcome").hidden = false;
      if (location.search.includes("error") || location.hash.includes("error"))
        say("Sign-in failed. Please retry.");
      history.replaceState(null, "", "/");
      return;
    }
    if (!session || signedIn) return;
    signedIn = true;
    history.replaceState(null, "", "/");
    setTimeout(() => {
      if (!signedIn) return;
      lobby();
      channel = client
        .channel("room-changes")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "lockin_signal",
            filter: "account=eq." + session.user.id,
          },
          ({ new: change }) => {
            if (change.room === rid) updateRoom();
          },
        )
        .subscribe((state) => {
          active = state === "SUBSCRIBED";
          if (active) updateRoom();
        });
    }, 0);
  });
}
async function act(action, fields = {}) {
  const current = rid;
  try {
    const result = await request("action", { room: rid, action, ...fields });
    if (action === "logout") {
      sessionStorage.clear();
      return;
    }
    if (current !== rid) return;
    sheet.close();
    if (["close", "leave"].includes(action)) return lobby();
    if (["create", "join"].includes(action)) {
      openRoom(result.room, action === "create");
      return;
    }
    if (action === "add") {
      if (fields.kind === "chat") {
        $("message").value = "";
        growInput();
        sessionStorage.removeItem(draft());
        reply(null);
      }
      $("search").value = "";
      pages = [];
      before = 0;
    }
    version = 0;
    await refresh(action === "add");
    if (["rotate", "remove"].includes(action) && room) details();
    return true;
  } catch (e) {
    say(e.message);
  }
}
async function lobby() {
  epoch++;
  pending = false;
  rid = 0;
  room = null;
  sheet.close();
  $("study").hidden = true;
  feed.replaceChildren();
  try {
    user = await request("me");
    $("welcome").hidden = true;
    $("home").hidden = false;
    $("greeting").textContent = "Hi, " + user.name.split(" ")[0] + ".";
    $("rooms").replaceChildren();
    if (!user.rooms.length)
      $("rooms").append(
        el(
          "p",
          "Create a study room or ask a classmate for their eight-character code.",
        ),
      );
    for (const r of user.rooms) {
      const b = button("", () => openRoom(r.id));
      const text = el("div", r.title, "grow");
      text.append(el("small", r.host ? "Host" : "Member"));
      b.append(
        el("span", Array.from(r.title)[0].toUpperCase(), "badge"),
        text,
        el("span", "›"),
      );
      $("rooms").append(b);
    }
  } catch (e) {
    if (!$("welcome").hidden) {
      if (location.search.includes("login=failed"))
        say("Sign-in failed. Please try again.");
    } else {
      $("welcome").hidden = false;
      say(e.message);
    }
  }
}
$("create").onclick = () =>
  form("Create room", "Create room", [["Room name", 60]], (title) =>
    act("create", { title }),
  );
$("join").onclick = () =>
  form("Join a room", "Join room", [["Room code", 12]], (code) =>
    act("join", { code: code.replace(/\s/g, "") }),
  );
$("logout").onclick = () => act("logout");
$("back").onclick = lobby;
function draft() {
  return "draft-" + user.id + "-" + rid;
}
async function openRoom(id, invite = false) {
  rid = id;
  room = null;
  $("clock").textContent = "Focus";
  $("home").hidden = true;
  $("study").hidden = false;
  $("title").textContent = "Opening…";
  $("members").textContent = "";
  $("goal").hidden = true;
  $("message").value = sessionStorage.getItem(draft()) || "";
  reply(null);
  await select("chat");
  if (invite && room?.code) details();
}
for (const [key, label] of Object.entries(sections)) {
  const b = button(label, () => select(key));
  b.prepend(icon(key));
  b.dataset.key = key;
  $("tabs").append(b);
}
function select(k) {
  kind = k;
  before = 0;
  pages = [];
  version = 0;
  $("search").value = "";
  $("search").placeholder = "Search " + sections[k].toLowerCase();
  $("add").hidden = k === "chat" || ["saved", "pins", "all"].includes(k);
  $("export").hidden = k !== "note";
  $("compose").hidden = k !== "chat";
  $("reply").hidden = k !== "chat" || !parent;
  for (const b of $("tabs").children) {
    b.classList.toggle("active", b.dataset.key === k);
    b.setAttribute("aria-pressed", String(b.dataset.key === k));
    if (b.dataset.key === k)
      b.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  feed.replaceChildren();
  if (k === "chat") growInput();
  return refresh(true);
}
$("search").oninput = () => {
  clearTimeout(timer);
  epoch++;
  before = 0;
  pages = [];
  version = 0;
  timer = setTimeout(() => refresh(true), 260);
};
async function refresh(reset = false) {
  if (!rid) return;
  const ticket = ++epoch;
  pending = true;
  try {
    const query = new URLSearchParams({
      kind,
      q: $("search").value,
      v: version,
      before,
    });
    const data = await request("room/" + rid + "?" + query);
    if (ticket !== epoch || !data) return;
    room = data;
    version = data.version;
    offset = data.now * 1000 - Date.now();
    $("title").textContent = data.title;
    $("members").textContent =
      Object.keys(data.members).length +
      (Object.keys(data.members).length === 1 ? " member" : " members");
    $("goal").hidden = !data.goal;
    $("goal").textContent = "◎  " + data.goal;
    tick();
    const bottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 70,
      top = feed.scrollTop;
    feed.replaceChildren();
    if (before)
      feed.append(
        button("← Newer", () => {
          before = pages.pop() || 0;
          version = 0;
          refresh(true);
        }),
      );
    if (!data.rows.length) {
      const empty = el("div", null, "empty");
      empty.append(
        el("strong", $("search").value ? "No results" : sections[kind]),
        el("p", $("search").value ? "Try another search." : hints[kind]),
      );
      empty.prepend(icon(kind));
      feed.append(empty);
    }
    const older = button("Older →", () => {
      pages.push(before);
      before = data.rows.at(-1).id;
      version = 0;
      refresh(true);
    });
    if (data.more && kind === "chat") feed.prepend(older);
    for (const row of kind === "chat" ? [...data.rows].reverse() : data.rows)
      feed.append(render(row));
    if (data.more && kind !== "chat") feed.append(older);
    tick();
    feed.scrollTop =
      kind === "chat" && (reset || bottom)
        ? feed.scrollHeight
        : reset
          ? 0
          : top;
  } catch (e) {
    if (ticket !== epoch) return;
    if (e.message.startsWith("Access denied")) {
      await lobby();
      say("This room is no longer available.");
    } else $("members").textContent = "Reconnecting…";
    version = 0;
  } finally {
    if (ticket === epoch) {
      pending = false;
      if (rerun) {
        rerun = false;
        updateRoom();
      }
    }
  }
}
function render(r) {
  const chat = r.kind === "chat",
    mine = r.author === user.id;
  const n = el("article", null, chat ? "chat" + (mine ? " mine" : "") : "");
  const time = new Date(r.stamp * 1000).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const more = button("•••", () => options(r), "more");
  more.setAttribute("aria-label", "Item options");
  const meta = el("small");
  meta.append(
    el(
      "b",
      (r.pinned ? "◆ " : "") +
        (r.personal.saved ? "★ " : "") +
        (kind !== r.kind ? sections[r.kind] + " · " : "") +
        (mine ? "You" : r.name),
    ),
    "  ·  " + time + (r.edited ? " · edited" : ""),
  );
  n.append(more, meta);
  if (r.quote) n.append(el("blockquote", r.quote));
  n.append(el("div", r.body));
  const f = el("footer");
  const run = (action, args = {}) => act(action, { id: r.id, ...args });
  if (r.kind === "link") {
    const link = el("a", "Open resource ↗");
    link.href = r.extra;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    try {
      f.append(link, el("small", new URL(r.extra).hostname));
    } catch {
      f.append(el("small", "Invalid address"));
    }
  }
  if (["task", "question"].includes(r.kind)) {
    f.append(
      button(
        r.done
          ? "✓ " + (r.kind === "task" ? "Complete" : "Resolved")
          : r.kind === "task"
            ? "Mark complete"
            : "Resolve",
        () => run("done"),
        r.done ? "primary" : "",
      ),
    );
    if (r.extra) f.append(el("small", "Due " + r.extra));
  }
  if (r.kind === "poll")
    for (const choice of ["yes", "no"])
      f.append(
        button(
          (choice === "yes" ? "Yes" : "No") + " · " + r[choice],
          () => run("vote", { choice }),
          r.vote === choice ? "primary" : "",
        ),
      );
  if (r.kind === "card") {
    const due = r.personal.due;
    const reviewLabel = el("small");
    reviewLabel.dataset.due = due || 0;
    f.append(
      button("Review", () =>
        modal(
          "Recall first",
          el("p", r.body),
          button(
            "Reveal answer",
            () =>
              modal(
                "Check your answer",
                el("p", r.body),
                el("strong", r.extra),
                button("Again in 1 minute", () =>
                  run("review", { known: false }),
                ),
                button(
                  "Got it",
                  () => run("review", { known: true }),
                  "primary",
                ),
              ),
            "primary",
          ),
        ),
      ),
      reviewLabel,
    );
  }
  if (r.kind === "question")
    f.append(button("Answer in chat", () => respond(r)));
  if (f.childElementCount) n.append(f);
  return n;
}
function options(r) {
  const run = (a) => act(a, { id: r.id });
  const nodes = [
    button("Reply in chat", () => respond(r)),
    button(r.personal.saved ? "Unsave" : "Save privately", () => run("save")),
  ];
  if (room.code)
    nodes.push(
      button(r.pinned ? "Unpin" : "Pin for everyone", () => run("pin")),
    );
  if (user.id === r.author)
    nodes.push(
      button("Edit", () =>
        form(
          "Edit " + sections[r.kind],
          r.kind === "poll" ? "Save and reset votes" : "Save",
          [["Text", 4000, r.body, "long"]],
          (body) => act("edit", { id: r.id, body }),
        ),
      ),
    );
  if (room.code || user.id === r.author)
    nodes.push(
      button(
        "Delete",
        () => {
          if (confirm("Delete this item for everyone?")) run("delete");
        },
        "danger",
      ),
    );
  modal("Options", ...nodes);
}
function reply(r) {
  parent = r?.id || null;
  $("reply").hidden = !r;
  $("reply").replaceChildren();
  if (r)
    $("reply").append(
      button("×", () => reply(null)),
      " " + r.body.slice(0, 85),
    );
}
function respond(r) {
  sheet.close();
  select("chat");
  reply(r);
  $("message").focus();
}
$("message").oninput = () =>
  sessionStorage.setItem(draft(), $("message").value);
$("message").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("compose").requestSubmit();
  }
};
$("compose").onsubmit = async (e) => {
  e.preventDefault();
  const i = $("message");
  if (i.readOnly || !i.value.trim()) return;
  i.focus();
  i.readOnly = true;
  await act("add", { kind: "chat", body: i.value, parent });
  i.readOnly = false;
};
$("add").onclick = () => {
  const fields = [
    [
      {
        task: "Task",
        note: "Shared note",
        card: "Front",
        link: "Resource title",
        poll: "Yes or no question",
        question: "Question",
      }[kind],
      4000,
      "",
      "long",
    ],
  ];
  if (kind === "card") fields.push(["Answer", 1500, "", "long"]);
  if (kind === "link") fields.push(["HTTPS address", 1500, "", "url"]);
  if (kind === "task")
    fields.push(["Due date (optional)", 10, "", "date", true]);
  form(sections[kind], "Post to room", fields, (body, extra) =>
    act("add", { kind, body, extra }),
  );
};
$("export").onclick = () => {
  if (!room || kind !== "note" || !version) return;
  const url = URL.createObjectURL(
    new Blob([room.rows.map((r) => r.name + "\n" + r.body).join("\n\n")], {
      type: "text/plain",
    }),
  );
  const a = el("a");
  a.href = url;
  a.download = "study-notes.txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
function details() {
  if (!room) return;
  const nodes = [];
  if (room.code) {
    nodes.push(
      el("strong", room.code),
      button(
        "Copy room code",
        async () => {
          try {
            await navigator.clipboard.writeText(room.code);
            say("Copied");
          } catch {
            prompt("Room code", room.code);
          }
        },
        "primary",
      ),
      button("Replace code", () => {
        if (confirm("Stop new joins with the old code?")) act("rotate");
      }),
      button("Set study goal", () =>
        form(
          "Today’s goal",
          "Update",
          [["Goal", 180, room.goal, "text", true]],
          (body) => act("goal", { body }),
        ),
      ),
    );
  }
  for (const [id, name] of Object.entries(room.members)) {
    const row = el("div", name + (+id === room.owner ? " · Host" : ""), "line");
    if (room.code && +id !== user.id)
      row.append(
        button(
          "Remove",
          () => {
            if (confirm("Remove this member and replace the code?"))
              act("remove", { target: +id });
          },
          "danger",
        ),
      );
    nodes.push(row);
  }
  const label = room.code ? "Delete room" : "Leave room";
  nodes.push(
    button(
      label,
      () => {
        if (
          confirm(
            room.code
              ? "Delete all room history for everyone?"
              : "Leave this room? Your posts will stay.",
          )
        )
          act(room.code ? "close" : "leave");
      },
      "danger",
    ),
  );
  modal(room.title, ...nodes);
}
$("details").onclick = details;
function tick() {
  if (!room) return;
  for (const label of feed.querySelectorAll("[data-due]")) {
    const when = Number(label.dataset.due) * 1000;
    label.textContent =
      when > Date.now() + offset
        ? "Review " + new Date(when).toLocaleString()
        : "Due now";
  }
  const s = Math.ceil(room.until - (Date.now() + offset) / 1000);
  $("clock").textContent =
    s > 0
      ? room.mode +
        " " +
        Math.floor(s / 60) +
        ":" +
        String(s % 60).padStart(2, "0")
      : "Focus";
}
$("clock").onclick = () => {
  if (!room) return;
  modal(
    "Group timer",
    ...(room.code
      ? [25, 50, 5, 0].map((minutes) =>
          button(
            minutes
              ? minutes + " min " + (minutes === 5 ? "break" : "focus")
              : "Stop timer",
            () => act("timer", { minutes }),
          ),
        )
      : [
          el(
            "p",
            "Your host can start a shared timer. The countdown appears in the header.",
          ),
        ]),
  );
};
setInterval(tick, 1000);
setInterval(() => {
  if (!active || !version) updateRoom();
}, 10000);
document.onvisibilitychange = updateRoom;
window.addEventListener("online", updateRoom);
async function recoveryCall(data) {
  const response = await fetch(PROJECT_URL + "/functions/v1/recover", {
    method: "POST",
    headers: { apikey: PUBLIC_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok)
    throw Error(result.message || "Could not process this request.");
  return result.message;
}
function forgot() {
  const form = el("form");
  const label = el("label", "Account email");
  const input = el("input");
  input.type = "email";
  input.required = true;
  input.autocomplete = "email";
  input.maxLength = 254;
  input.value = $("email").value;
  label.append(input);
  const submit = el("button", "Email me a reset link", "primary");
  form.append(label, submit);
  modal(
    "Reset password",
    el(
      "p",
      "Enter the email you used to create your account. The link can be used once and expires in 15 minutes.",
    ),
    form,
  );
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    submit.textContent = "Requesting…";
    try {
      const message = await recoveryCall({
        action: "request",
        email: input.value,
      });
      if (!form.isConnected || !sheet.open) return;
      $("email").value = input.value;
      chooseMode(false);
      modal(
        "Check your email",
        el("p", message),
        button("Back to sign in", () => sheet.close(), "primary"),
      );
    } catch (err) {
      if (form.isConnected && sheet.open) say(err.message);
    } finally {
      submit.disabled = false;
      submit.textContent = "Email me a reset link";
    }
  };
}
$("forgot").onclick = forgot;
function resetPage(token) {
  history.replaceState(null, "", "/");
  $("welcome").hidden = false;
  $("authMode").hidden = $("authForm").hidden = $("forgot").hidden = true;
  const box = $("resetForm");
  box.hidden = false;
  box.onsubmit = async (e) => {
    e.preventDefault();
    if ($("setPassword").disabled) return;
    const password = $("newPassword").value;
    if (password !== $("confirmPassword").value) {
      $("resetError").textContent = "Passwords do not match.";
      return;
    }
    $("setPassword").disabled = true;
    try {
      const message = await recoveryCall({ action: "reset", token, password });
      box.reset();
      box.replaceChildren(
        el("strong", message),
        button(
          "Back to sign in",
          async () => {
            await client.auth.signOut({ scope: "local" }).catch(() => {});
            location.replace("/#signin");
          },
          "primary",
        ),
      );
    } catch (err) {
      $("resetError").textContent = err.message;
    } finally {
      if ($("setPassword")) $("setPassword").disabled = false;
    }
  };
}
const resetToken = new URLSearchParams(location.hash.slice(1)).get("reset");
if (resetToken) resetPage(resetToken);
else {
  if (location.hash === "#signin") chooseMode(false);
  start();
}
