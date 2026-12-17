/* The PDF handouts that ship with the site.

   Each one lives in public/files/ and is downloaded from the same place as the site, so
   there is no external host, no link to break and nothing to pay for.

   A row appears on the Files page only once its video is actually public. That is driven
   by the video's publish time stored here, not by anyone editing the site on the day: at
   8:00 PM Cairo the row appears on its own on the next page load. A file whose video is
   private, or has no date yet, stays hosted but unlisted. */

export type Handout = {
    id: string;
    file: string;              // name inside public/files/
    title: string;             // what the PDF is
    desc: string;              // one line under the title
    subject: string;           // the heading it groups under on the page
    videoTitle: string;        // the video it belongs to
    videoUrl: string;          // that video's link
    publishAt: string | null;  // when the video goes public (Cairo time), null while undated
};

export const HANDOUTS: Handout[] = [
    {
        id: 'cardiac',
        file: 'cardiac-electrolytes-15-questions.pdf',
        title: 'Cardiac and Electrolytes',
        desc: '15 nursing questions with answers and reasons.',
        subject: 'Cardiac and Electrolytes',
        videoTitle: 'Cardiac and Electrolytes: 15 Nursing Questions With Answers and Reasons',
        videoUrl: 'https://youtu.be/gThy1wtXg7U',
        publishAt: '2026-12-18T20:00:00+02:00',
    },
    {
        id: 'pharm',
        file: 'pharmacology-drug-safety-15-questions.pdf',
        title: 'Pharmacology and Drug Safety',
        desc: '15 nursing questions with answers and reasons.',
        subject: 'Pharmacology and Drug Safety',
        videoTitle: 'Pharmacology and Drug Safety: 15 Questions Every Nursing Student Should Nail',
        videoUrl: 'https://youtu.be/EHhl9a8B-xw',
        publishAt: '2026-12-25T20:00:00+02:00',
    },
    {
        /* the video is still a private draft with no date, so this row stays out entirely
           until it is published */
        id: 'clinical',
        file: 'clinical-skills-equipment-15-questions.pdf',
        title: 'Clinical Skills and Equipment',
        desc: '15 nursing questions with answers and reasons.',
        subject: 'Clinical Skills and Equipment',
        videoTitle: '',
        videoUrl: 'https://youtu.be/3kTKLz0ftbA',
        publishAt: null,
    },
];

/* True when that video is public at `now`: it has a link and its publish time has passed. */
export function isLive(h: Handout, now: number = Date.now()): boolean {
    if (!h.videoUrl || !h.publishAt) return false;
    const t = Date.parse(h.publishAt);
    return !Number.isNaN(t) && now >= t;
}

/* The ones to list right now, in the order above. */
export const publishedHandouts = (now: number = Date.now()) => HANDOUTS.filter((h) => isLive(h, now));
