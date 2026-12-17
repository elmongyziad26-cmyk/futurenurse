/* ── what the site offers, in one place ──────────────────
   Prices, the three ways to pay, and the two plan lists. The plans page, the payment
   rows, the footer and the help assistant all read from here, so a number can never be
   written twice and drift apart. */
import { FCOUNT } from './fundamentals';

/* Ziad's numbers, agreed on 17 December 2026, with the dollar as the base price: 2 USD a
   month, 15 USD a year. Anyone paying locally by Vodafone Cash or InstaPay pays the
   Egyptian equivalent, 100 and 800 pounds. */
export const PRICE = { currency: 'USD', free: '0', month: '2', year: '15', egpMonth: '100', egpYear: '800' };

/* The founder's own numbers, public by his choice. The wallet and InstaPay addresses are
   the same line; PayPal carries the dollar price for anyone outside Egypt. */
export const PAY = {
    wallet: '01010847593',
    instapay: '01010847593',
    paypal: 'https://paypal.me/ziadelmongy',
    whatsapp: '201010847593',
    egp: { month: PRICE.egpMonth, year: PRICE.egpYear },
    usd: { month: PRICE.month, year: PRICE.year },
};

export const CONTACT = { local: '01010847593', tel: '+201010847593', whatsapp: `https://wa.me/${PAY.whatsapp}` };
/* Vodafone Egypt's own money-transfer menu, *9*7#. The number is not baked into the code on
   purpose: the pre-filled form fails on some lines, so the dialer opens the menu and the
   sender picks transfer money. */
export const CASH_MENU = 'tel:*9*7%23';
export const DONATE = { vodafoneCash: PAY.wallet, paypalUrl: PAY.paypal };

export const WAYS: { id: string; name: string; value: string; cur: 'EGP' | 'USD'; month: string; year: string; hint: string }[] = [
    { id: 'cash', name: 'Vodafone Cash', value: PAY.wallet, cur: 'EGP', month: PAY.egp.month, year: PAY.egp.year, hint: 'Send the amount from your Vodafone Cash wallet to this number.' },
    { id: 'insta', name: 'InstaPay', value: PAY.instapay, cur: 'EGP', month: PAY.egp.month, year: PAY.egp.year, hint: 'Send the amount through InstaPay to this number.' },
    { id: 'paypal', name: 'PayPal', value: PAY.paypal, cur: 'USD', month: PAY.usd.month, year: PAY.usd.year, hint: 'Paying from outside Egypt: open the link and send the dollar amount for the plan you want.' },
];

/* the table Ziad reads and can change: one line per item, exactly what each card lists */
export const TIER_FREE: string[] = [
    `${FCOUNT()} fundamentals questions`,
    'The daily question',
    'The dictionary, with Arabic meanings',
    'The files reader: every topic PDF',
    'Your own quiz saved as a PDF',
];
/* What the free plan does not open, listed crossed on its card. */
export const TIER_FREE_LOCKED: string[] = [
    'The specialties bank',
    'Exams and a certificate',
    'Flashcards',
];
export const TIER_PREMIUM: string[] = [
    'The specialties bank',
    'Exams and a certificate',
    'Flashcards',
    'Videos',
    'Mistakes',
    'Leaderboard',
    'Saved questions',
];
