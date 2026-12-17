/* The PDF handouts that ship with the site.

   Each one lives in public/files/ and is downloaded from the same place as the site, so
   there is no external host, no link to break and nothing to pay for.

   A row only appears on the Files page once its video is actually public: `published` is
   the switch. A video that is private, unlisted or still scheduled keeps its file here but
   is not listed, so nobody is offered a handout for a video they cannot watch yet. */

export type Handout = {
    id: string;
    file: string;          // name inside public/files/
    title: string;         // what the PDF is
    desc: string;          // one line under the title
    subject: string;       // the heading it groups under on the page
    videoTitle: string;    // the video it belongs to
    videoUrl: string;      // that video's link
    published: boolean;    // true only once the video is public
};

export const HANDOUTS: Handout[] = [
    {
        id: 'cardiac',
        file: 'cardiac-electrolytes-15-questions.pdf',
        title: 'Cardiac and Electrolytes',
        desc: '15 nursing questions with answers and reasons.',
        subject: 'Cardiac and Electrolytes',
        videoTitle: '',
        videoUrl: '',
        published: false,
    },
    {
        id: 'pharm',
        file: 'pharmacology-drug-safety-15-questions.pdf',
        title: 'Pharmacology and Drug Safety',
        desc: '15 nursing questions with answers and reasons.',
        subject: 'Pharmacology and Drug Safety',
        videoTitle: '',
        videoUrl: '',
        published: false,
    },
    {
        id: 'clinical',
        file: 'clinical-skills-equipment-15-questions.pdf',
        title: 'Clinical Skills and Equipment',
        desc: '15 nursing questions with answers and reasons.',
        subject: 'Clinical Skills and Equipment',
        videoTitle: '',
        videoUrl: '',
        published: false,
    },
];

/* The ones whose video is public, in the order they are listed above. */
export const publishedHandouts = () => HANDOUTS.filter((h) => h.published && h.videoUrl);
