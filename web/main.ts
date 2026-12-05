import {
  Component,
  ChangeDetectorRef,
  inject,
  provideZonelessChangeDetection,
} from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
interface Book {
  id: string;
  title: string;
  year: number;
  status: string;
  cover: string;
  description: string;
}
interface Chapter {
  id: string;
  title: string;
  num: string;
  group: string;
  external: boolean;
  vol: string;
}
interface Mark {
  book: Book;
  chapter: Chapter;
  page: number;
}
interface List<T> {
  items: T[];
  total: number;
}
function saved(): Mark[] {
  try {
    return JSON.parse(localStorage.getItem("marks") || "[]");
  } catch {
    return [];
  }
}
@Component({ selector: "nori-app", templateUrl: "reader.html" })
class Reader {
  cd = inject(ChangeDetectorRef);
  books: Book[] = [];
  chapters: Chapter[] = [];
  pages: string[] = [];
  marks: Mark[] = [];
  favorites: Book[] = [];
  only = false;
  ready = false;
  setup = false;
  checking = false;
  problem = "";
  pending = new Map<string, any>();
  sending = false;
  timer?: ReturnType<typeof setTimeout>;
  delta = 0;
  migration = false;
  async request(body?: object) {
    const r = await fetch(
      "/api/shelf",
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            keepalive: JSON.stringify(body).length < 15000,
            signal: AbortSignal.timeout(18000),
          }
        : { cache: "no-store", signal: AbortSignal.timeout(18000) },
    );
    if (!r.ok)
      throw Error(
        r.status === 401
          ? "Confira a senha ou o código. Se a sessão expirou, entre novamente."
          : "Falha na sincronização. Tente novamente.",
      );
    return r.json();
  }
  apply(data: any) {
    this.delta = data.now - Date.now();
    this.marks = data.items
      .filter((x: any) => x.chapter)
      .sort((a: any, b: any) => b.time - a.time);
    this.favorites = data.items
      .filter((x: any) => x.favorite)
      .sort((a: any, b: any) => b.starTime - a.starTime)
      .map((x: any) => x.book);
  }
  async connect(password?: string, code?: string) {
    if (this.checking || this.sending) return;
    if (this.ready && this.pending.size) {
      this.flush();
      return;
    }
    this.checking = true;
    this.problem = "";
    try {
      const data = await this.request(
        password ? { password, code } : undefined,
      );
      this.setup = !!data.setup;
      if (!data.items) {
        this.ready = false;
        return;
      }
      if (!this.pending.size) this.apply(data);
      if (!this.ready) {
        this.ready = true;
        const old = saved();
        if (old.length) {
          this.migration = true;
          old.forEach((m, i) => {
            if (!this.pending.has(m.book.id))
              this.pending.set(m.book.id, { ...m, at: old.length - i });
          });
        }
        this.search("");
      }
    } catch (e) {
      this.problem = (e as Error).message;
    } finally {
      this.checking = false;
      if (this.pending.size && this.ready) this.flush();
      this.cd.markForCheck();
    }
  }
  async logout() {
    if (!confirm("Sair da estante neste aparelho?")) return;
    try {
      await this.request({ logout: true });
      location.reload();
    } catch {
      this.problem = "Não foi possível sair.";
      this.cd.markForCheck();
    }
  }
  starred(b: Book) {
    return this.favorites.some((x) => x.id === b.id);
  }
  star(b: Book) {
    const favorite = !this.starred(b);
    this.favorites = favorite
      ? [b, ...this.favorites]
      : this.favorites.filter((x) => x.id !== b.id);
    this.pending.set("star" + b.id, {
      book: b,
      favorite,
      at: Date.now() + this.delta,
    });
    this.flush();
  }
  async flush() {
    if (!this.ready || this.sending || this.checking || !this.pending.size)
      return;
    this.sending = true;
    this.problem = "";
    const batch = [...this.pending].slice(0, 50);
    try {
      const data = await this.request({ updates: batch.map((x) => x[1]) });
      batch.forEach(([k, v]) => {
        if (this.pending.get(k) === v) this.pending.delete(k);
      });
      if (!this.pending.size) {
        this.apply(data);
        if (this.migration) {
          try {
            localStorage.removeItem("marks");
          } catch {}
          this.migration = false;
        }
      }
    } catch (e) {
      this.problem = (e as Error).message;
      if (this.problem.startsWith("Confira")) this.ready = false;
    } finally {
      this.sending = false;
      if (!this.problem && this.pending.size) this.flush();
      this.cd.markForCheck();
    }
  }

  book?: Book;
  chapter?: Chapter;
  q = "";
  sort = "popular";
  total = 0;
  busy = false;
  error = "";
  retry = () => {};
  page = 0;
  hidden = false;
  reverse = false;
  notice = "";
  ticket = 0;
  catalogY = 0;
  constructor() {
    this.connect();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.flush();
      else if (this.ready) this.connect();
    });
    window.ononline = () => this.connect();
    window.onpagehide = () => this.flush();
    window.onbeforeunload = (e) => {
      if (this.pending.size) e.preventDefault();
    };
    window.onpopstate = () => this.leave();
  }
  async run<T>(params: Record<string, string>, done: (data: T) => void) {
    const t = ++this.ticket;
    this.busy = true;
    this.error = "";
    this.retry = () => {
      this.run(params, done);
    };
    try {
      const r = await fetch("/api/dex?" + new URLSearchParams(params));
      if (!r.ok) throw Error();
      const data = await r.json();
      if (t === this.ticket) {
        this.busy = false;
        done(data);
      }
    } catch {
      if (t === this.ticket) {
        this.busy = false;
        this.error =
          "Não foi possível carregar do MangaDex. Aguarde um pouco e tente novamente.";
      }
    } finally {
      this.cd.markForCheck();
    }
  }
  search(q: string, sort = this.sort, more = false) {
    this.only = false;
    this.sort = sort;
    this.q = q.trim();
    if (!more) {
      this.books = [];
      this.total = 0;
    }
    this.run<List<Book>>(
      { q: this.q, sort, offset: String(this.books.length) },
      (r) => {
        this.books.push(...r.items);
        this.total = r.items.length ? r.total : this.books.length;
      },
    );
  }
  open(b: Book, resume?: Mark) {
    this.catalogY = scrollY;
    history.pushState(null, "", "#capitulos");
    this.book = b;
    this.chapters = [];
    this.reverse = false;
    scrollTo(0, 0);
    const load = () =>
      this.run<List<Chapter>>(
        { mode: "chapters", id: b.id, offset: String(this.chapters.length) },
        (r) => {
          this.chapters.push(...r.items);
          if (r.items.length && this.chapters.length < r.total) {
            load();
            return;
          }
          const c = this.chapters.find((c) => c.id === resume?.chapter.id);
          if (c && !c.external) this.read(c);
        },
      );
    load();
  }
  get mark() {
    return this.marks.find((m) => m.book.id === this.book?.id);
  }
  get resume() {
    return this.chapters.find(
      (c) => c.id === this.mark?.chapter.id && !c.external,
    );
  }
  get ordered() {
    return this.reverse ? [...this.chapters].reverse() : this.chapters;
  }
  label(c: Chapter) {
    return c.num ? "Cap. " + c.num : c.title || "Especial";
  }
  near(step: number) {
    const current = this.chapter!;
    for (
      let i = this.chapters.indexOf(current) + step;
      this.chapters[i];
      i += step
    ) {
      const c = this.chapters[i];
      if (!current.num || c.num !== current.num || c.vol !== current.vol)
        return c;
    }
    return undefined;
  }
  read(c: Chapter) {
    if (c.external) {
      window.open("https://mangadex.org/chapter/" + c.id, "_blank", "noopener");
      return;
    }
    if (!this.chapter) history.pushState(null, "", "#leitor");
    this.chapter = c;
    this.pages = [];
    this.hidden = false;
    this.notice = "";
    this.run<string[]>({ mode: "pages", id: c.id }, (urls) => {
      if (!urls.length) throw Error();
      this.pages = urls;
      this.page = Math.min(
        urls.length - 1,
        this.mark?.chapter.id === c.id ? this.mark.page : 0,
      );
      this.cd.detectChanges();
      document.getElementById("p" + this.page)?.scrollIntoView();
      this.save();
    });
  }
  record(el: HTMLElement) {
    const hit = document
      .elementFromPoint(el.clientWidth / 2, el.clientHeight * 0.4)
      ?.closest("figure");
    const i = hit
      ? Number(hit.id.slice(1))
      : el.scrollTop + el.clientHeight >= el.scrollHeight - 2
        ? this.pages.length - 1
        : this.page;
    if (this.pages[i] && this.page !== i) {
      this.page = i;
      this.save();
    }
  }
  save() {
    this.marks = [
      { book: this.book!, chapter: this.chapter!, page: this.page },
      ...this.marks.filter((m) => m.book.id !== this.book!.id),
    ];
    this.pending.set(this.book!.id, {
      ...this.marks[0],
      at: Date.now() + this.delta,
    });
    if (!this.timer)
      this.timer = setTimeout(() => {
        this.timer = undefined;
        this.flush();
      }, 1600);
  }
  back() {
    history.back();
  }
  leave() {
    this.flush();
    ++this.ticket;
    this.busy = false;
    this.error = "";
    if (this.chapter) {
      if (document.fullscreenElement) document.exitFullscreen();
      this.chapter = undefined;
      this.pages = [];
      this.cd.detectChanges();
      document
        .getElementById(this.mark?.chapter.id || "")
        ?.scrollIntoView({ block: "center" });
    } else {
      this.book = undefined;
      this.cd.detectChanges();
      scrollTo(0, this.catalogY);
      if (!this.books.length) this.search(this.q);
    }
  }
  async full() {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      this.notice =
        "Para ocultar o navegador, adicione o app à tela de início.";
    }
    this.hidden = true;
    this.cd.markForCheck();
  }
}
bootstrapApplication(Reader, { providers: [provideZonelessChangeDetection()] });
