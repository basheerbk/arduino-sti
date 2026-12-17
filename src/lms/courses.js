// The courses on the home page, in order. To add one: give it a page of its own, a row in the
// Supabase courses table with the same `id` (its price lives there), and an entry here.
// Without an `href` it shows as coming soon, with nothing to open.
// `learn` is where its lessons open; `trial` the free first lesson, shown beside Enroll now.
// `ml` holds the Malayalam of the text and facts, for the home page's language switch.
export const COURSES = [
  {
    id: 'arduino',
    learn: '/learn.html',
    trial: '/learn.html#/c01',
    title: 'Arduino and IoT Foundations',
    text: 'Start from zero. Learn circuits, sensors, displays and motors with the Arduino Uno, and finish with smart devices of your own.',
    facts: ['31 lessons', '14 projects', 'Beginner', 'Malayalam'],
    ml: {
      text: 'ആദ്യം മുതൽ തുടങ്ങാം. Arduino Uno ഉപയോഗിച്ച് circuit, sensor, display, motor എന്നിവ പഠിക്കാം. അവസാനം സ്വന്തമായി smart ഉപകരണങ്ങൾ ഉണ്ടാക്കാം.',
      facts: ['31 lessons', '14 projects', 'തുടക്കക്കാർക്ക്', 'മലയാളം'],
    },
    picture: '/brand/art/module-1.webp',
    href: '/course.html',
  },
  {
    title: 'ESP32 and Wi-Fi',
    text: 'Connect your projects to Wi-Fi, control them from a phone and see their readings from anywhere.',
    facts: ['After Arduino Foundations'],
    ml: {
      text: 'Projects Wi-Fi-യുമായി ബന്ധിപ്പിക്കാം, phone-ൽ നിന്ന് നിയന്ത്രിക്കാം, അളക്കുന്ന വിവരങ്ങൾ എവിടെയിരുന്നും കാണാം.',
      facts: ['Arduino Foundations-ന് ശേഷം'],
    },
  },
];
