/* The illustrated question preview, in its own module so the router can fetch it on
   its own: a visitor who opens this page should not download the bank, the exam engine,
   the flashcards or the member area first. */
import React from 'react';
import { Shell, Head } from '../common';
import { QCard } from '../qcard';
import type { BankQ } from '../data';
import q8Wound from '../photos/q8-wound.webp';

const Q8: BankQ = {
    i: 'ah008', t: 'Perioperative care', l: 'medium',
    s: 'Which sign suggests a wound infection after surgery?',
    o: [
        'A pulse of 122 with a blood pressure of 92/58 and cold hands.',
        'No urine passed for nine hours with a full bladder and a swollen lower abdomen.',
        'Increasing pain, redness, warmth and discharge with a fever.',
        'A dressing soaked through with fresh blood and a pulse that is rising.',
    ],
    k: 2,
    r: 'These signs suggest infection, so they are reported and the wound reviewed.',
    n: [
        'A fast pulse with a low pressure and cold hands is lost volume, and the wound is not what is causing it.',
        'Nine hours without urine and a full bladder is retention, which sits low in the abdomen and not in the wound.',
        '',
        'Fresh blood through the dressing is bleeding, which is a different problem from infection.',
    ],
    as: '', ao: [], ar: '', an: [],
};

function PreviewPage() {
    const [picked, setPicked] = React.useState<number | undefined>(undefined);
    return <Shell>
        <main className="fn-main"><Head eyebrow="Question bank" title="One question, illustrated" sub="Adult Health and Medical-Surgical Nursing, question 8. Tap an answer to see the reason." /><div className="fn-main-inner fn-narrow">
            <QCard q={Q8} num={8} picked={picked} onPick={(k) => setPicked(k)} figure={
                <figure className="fn-qfig">
                    <img src={q8Wound} alt="Cross-section of a sutured surgical wound with red, inflamed skin edges and discharge in the deeper layers." width={900} height={900} loading="lazy" decoding="async" />
                    <figcaption className="fn-qfig-cap">A sutured surgical wound, in section.</figcaption>
                </figure>
            } />
        </div></main>
    </Shell>;
}

export default PreviewPage;
