import React from 'react';
import { Link, useParams } from './files';
import * as db from './db';
import { HANDOUTS, isLive } from './handouts';
import { Q, TOPICS } from './data';
import { Head, Shell, fmtDate, SOCIAL } from './common';
import { PdfStack } from './pdfview';
import { usePremium, FREE_IDS } from './plans';
import { orderFor, newSeed } from './shuffle';

/* ── the PDF library: files that go with the videos, free for everyone ── */
function DownloadButton({ f }: { f: db.Pdf }) {
    const [url, setUrl] = React.useState('');
    React.useEffect(() => {
        if (f.path) return undefined;
        let made = '';
        db.getFile(f.id).then((blob) => { if (blob) { made = URL.createObjectURL(blob); setUrl(made); } });
        return () => { if (made) URL.revokeObjectURL(made); };
    }, [f.id, f.path]);
    const href = f.path || url;
    if (!href) return <span className="fn-tools-count">Stored in another browser</span>;
    return <a className="fn-filerow-a" href={href} download={f.path ? f.path.split('/').pop() : f.fileName}>Download the PDF</a>;
}

export function FilesPage() {
    /* the PDFs that ship with the site, all listed and downloadable now; the video link on a
       row appears only once that video is public (see src/handouts.ts) */
    const shipped: db.Pdf[] = HANDOUTS.map((h) => ({
        id: `handout-${h.id}`,
        title: h.title,
        desc: h.desc,
        subject: h.subject,
        video: isLive(h) ? h.videoTitle : '',
        videoUrl: isLive(h) ? h.videoUrl : '',
        path: `${import.meta.env.BASE_URL}files/${h.file}`,
        t: 0,
    }));
    const all = [...shipped, ...db.allPdfs()];
    const groups: Record<string, db.Pdf[]> = {};
    all.forEach((f) => { (groups[f.subject] = groups[f.subject] || []).push(f); });
    /* in the order the files are listed, not alphabetically */
    const subjects = Object.keys(groups);
    return <Shell>
        <main className="fn-main"><Head eyebrow="Files" title="Files" sub="The PDF for each topic, free to download." /><div className="fn-main-inner fn-narrow">
            {subjects.length === 0 ? <div className="fn-empty"><p>No files yet.</p><p className="fn-sub">A PDF appears here with each video that has one.</p></div> : null}
            {subjects.map((s) => <section key={s} className="fn-filesub">
                {groups[s].length > 1 ? <h2 className="fn-h3">{s}</h2> : null}
                <ul className="fn-nolist fn-filelist">
                    {groups[s].map((f) => <li key={f.id} className="fn-filecard fn-filerow">
                        <p className="fn-filerow-t">{f.title}</p>
                        <p className="fn-filerow-d">{f.desc}</p>
                        {f.video ? <p className="fn-card-count">From the video: {f.videoUrl
                            ? <a className="fn-card-link" href={f.videoUrl} target="_blank" rel="noopener noreferrer">{f.video}</a>
                            : f.video}</p> : null}
                        {f.id.indexOf('handout-') === 0
                            ? <Link className="fn-filerow-a" to={`/files/${f.id}`}>Read the PDF</Link>
                            : <DownloadButton f={f} />}
                    </li>)}
                </ul>
            </section>)}
            <p className="fn-tools-count">Free to download, one PDF for each topic.</p>
        </div></main>
    </Shell>;
}

/* ── one PDF, read inside the site, download for signed-in students ───── */
export function FileViewPage() {
    const { id } = useParams();
    const premium = usePremium();
    const h = HANDOUTS.find((x) => `handout-${x.id}` === id);
    const [pages, setPages] = React.useState(0);
    const [problem, setProblem] = React.useState('');
    if (!h) return <Shell>
        <main className="fn-main"><Head eyebrow="Files" title="File not found" sub="That file is not on the site." /><div className="fn-main-inner fn-narrow">
            <p><Link className="fn-filerow-a" to="/files">Back to Files</Link></p>
        </div></main>
    </Shell>;
    const url = `${import.meta.env.BASE_URL}files/${h.file}`;
    return <Shell>
        <main className="fn-main"><div className="fn-main-inner fn-narrow">
            {/* a slim head, so the paper is what fills the screen */}
            <div className="fn-pdfhead">
                <Link className="fn-filerow-a" to="/files">Back to Files</Link>
                <p className="fn-pdftitle">{h.title}</p>
                <p className="fn-tools-count">{h.desc}</p>
            </div>
            <PdfStack url={url} onPages={setPages} onError={setProblem} />
            {problem ? <p className="fn-error" role="alert">{problem}</p> : null}
            {/* the PDF's own link annotations are only pixels once a page is drawn to canvas,
                so the same three places are here as real links */}
            <ul className="fn-nolist fn-pdflinks">
                {SOCIAL.map((s) => <li key={s.label}><a href={s.href} target="_blank" rel="noopener noreferrer">
                    <img src={`${import.meta.env.BASE_URL}badges/${s.icon}`} alt="" />{s.label}
                </a></li>)}
            </ul>
            {/* reading is open to everyone; the download belongs to a premium account only, and
                the flag comes from the account record, the same one the premium menus read */}
            {premium ? <p className="fn-pdfdl"><a className="fn-filerow-a" href={url} download={h.file}>Download the PDF</a></p> : null}
            <p className="fn-tools-count"><Link className="fn-filerow-a" to="/files">Back to Files</Link></p>
        </div></main>
    </Shell>;
}

/* ── a printable handout per subject, built from the same questions ── */
export function HandoutPage() {
    const { subject } = useParams();
    const premium = usePremium();
    const name = subject && TOPICS.some((t) => t.n === subject) ? subject : TOPICS[0].n;
    const list = Q.filter((q) => q.t === name && (premium || FREE_IDS.has(q.i)));
    const [open, setOpen] = React.useState(true);
    /* one seed for the whole handout, so the printed answer letter matches the printed order */
    const [seed] = React.useState(newSeed);
    return <Shell>
        <main className="fn-main"><Head eyebrow="Handout" title={name} sub={`${list.length} questions with answers and reasons. Print it or save it as a PDF from your phone.`} /><div className="fn-main-inner fn-narrow">
            <div className="fn-noprint fn-actions">
                <button type="button" className="fn-btn" onClick={() => window.print()}>Print or save as PDF</button>
                <button type="button" className="fn-btn fn-btn-line" onClick={() => setOpen(!open)}>{open ? 'Hide the answers' : 'Show the answers'}</button>
                <Link className="fn-btn fn-btn-line" to="/files">Files from the videos</Link>
            </div>
            <ol className="fn-handout">{list.map((q) => {
                const order = orderFor(q.i, seed, q.o.length);
                return <li key={q.i}>
                <p className="fn-handout-q">{q.s}</p>
                <ol type="A" className="fn-handout-o">{order.map((idx) => <li key={idx}>{q.o[idx]}</li>)}</ol>
                {open ? <div className="fn-handout-a">
                    <p><strong>Answer: {['A', 'B', 'C', 'D'][order.indexOf(q.k)]}</strong></p>
                    <p>{q.n[q.k] || q.r}</p>
                </div> : null}
            </li>;
            })}</ol>
            <p className="fn-tools-count">Future Nurse · printed {fmtDate(Date.now())}{!premium ? ' · free plan' : ''}</p>
        </div></main>
    </Shell>;
}

/* ── weekly leaderboard ─────────────────────────────────── */
export function LeaderboardPage() {
    const week = Date.now() - 7 * 86400000;
    const me = db.session();
    /* Position first, then the two numbers behind it: the percentage right and how many
       questions the student answered to get there. The board is ordered by that percentage,
       so the position always matches the number printed beside it; a student who answered
       more questions wins a tie. */
    const all = db.users().filter((u) => u.role === 'student').map((u) => {
        const p = db.progress(u.id);
        const thisWeek = p.e.filter((x) => new Date(x.d).getTime() >= week);
        const correct = thisWeek.reduce((a, x) => a + x.c, 0);
        const answered = thisWeek.reduce((a, x) => a + x.n, 0);
        return { id: u.id, name: `${u.first} ${u.family}`, correct, answered, pct: answered ? Math.round((correct / answered) * 100) : 0, me: me === u.id };
    }).sort((a, b) => b.pct - a.pct || b.answered - a.answered || a.name.localeCompare(b.name));
    const rows = all.slice(0, 10);
    const mineAt = all.findIndex((r) => r.me);
    const mine = mineAt >= 0 ? all[mineAt] : null;
    const row = (r: typeof all[number], pos: number) => <li key={r.id} className={r.me ? 'is-me' : ''}>
        <span className="fn-board-n">{pos}</span>
        <span className="fn-board-name">{r.name}</span>
        <span className="fn-board-pct">{r.answered ? `${r.pct}%` : '-'}</span>
        <span className="fn-board-c">{r.answered}<small> answered</small></span>
    </li>;
    return <Shell>
        <main className="fn-main"><Head eyebrow="Leaderboard" title="Top 10 this week" sub="Every student's position, their percentage right, and how many questions they answered in exams over the last seven days." /><div className="fn-main-inner fn-narrow">
            {rows.length === 0 ? <div className="fn-empty"><p>No exams this week yet. Sit one and you are on the board.</p><Link className="fn-btn" to="/exam">Sit an exam</Link></div>
                : <ol className="fn-board">{rows.map((r, i) => row(r, i + 1))}</ol>}
            {mine && mineAt >= 10 ? <React.Fragment>
                <h2 className="fn-h3">Your position</h2>
                <ol className="fn-board fn-board-mine" start={mineAt + 1}>{row(mine, mineAt + 1)}</ol>
            </React.Fragment> : null}
            {mine && mine.answered === 0 ? <p className="fn-sub">You have not sat an exam in the last seven days, so you have no position yet.</p> : null}
            <p className="fn-tools-count">{db.REMOTE ? 'The board counts every student on the site.' : 'The board counts the students on this device.'}</p>
        </div></main>
    </Shell>;
}
