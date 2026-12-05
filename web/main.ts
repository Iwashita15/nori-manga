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
  marks = saved();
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
    this.search("");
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
    ].slice(0, 30);
    try {
      localStorage.setItem("marks", JSON.stringify(this.marks));
    } catch {
      this.notice = "Progresso salvo só nesta sessão.";
    }
  }
  back() {
    history.back();
  }
  leave() {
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
