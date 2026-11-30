// Plain-language guidance for each issue: what it means (US-17), who it affects (US-19), how to fix it (US-16)
// and a short code example (US-18), in English and Arabic. It covers the rules Baseerah finds most often;
// any other rule falls back to axe-core's own description and help text, with its guide link.

export const GROUPS = ['blind', 'lowVision', 'colourBlind', 'keyboard', 'cognitive', 'deaf'];

// Who an area of issues affects when a rule does not say more precisely.
const AREA_GROUPS = {
  altText: ['blind'],
  contrast: ['lowVision', 'colourBlind'],
  label: ['blind', 'keyboard', 'cognitive'],
  keyboard: ['keyboard', 'blind'],
  headings: ['blind', 'cognitive'],
  links: ['blind', 'cognitive'],
  other: ['blind'],
};

const RULES = {
  'image-alt': {
    en: {
      simple: 'A screen reader cannot tell what this image shows, so blind people miss its meaning.',
      fix: 'Add an alt attribute that says what the image shows. If the image is only decoration, use alt="".',
    },
    ar: {
      simple: 'قارئ الشاشة لا يعرف ما تعرضه الصورة، فيفوت المكفوفين معناها.',
      fix: 'أضف خاصية alt تصف ما تعرضه الصورة. وإن كانت للزينة فقط فاستخدم alt="".',
    },
    example: { bad: '<img src="team.jpg">', good: '<img src="team.jpg" alt="Our team at the Riyadh office">' },
  },
  'input-image-alt': {
    en: { simple: 'An image used as a button has no text, so a screen reader cannot say what it does.', fix: 'Add alt text that names the action, such as “Search”.' },
    ar: { simple: 'صورة تُستخدم زرًا بلا نص، فلا يستطيع قارئ الشاشة أن يقول ما تفعله.', fix: 'أضف نصًا بديلًا يذكر الإجراء، مثل «بحث».' },
    example: { bad: '<input type="image" src="go.png">', good: '<input type="image" src="go.png" alt="Search">' },
  },
  'area-alt': {
    en: { simple: 'A clickable area of an image map has no text, so its link has no name.', fix: 'Give every <area> an alt attribute that says where it goes.' },
    ar: { simple: 'منطقة قابلة للنقر في خريطة صورة بلا نص، فرابطها بلا اسم.', fix: 'أعطِ كل <area> خاصية alt تذكر وجهتها.' },
    example: { bad: '<area href="/riyadh" coords="…">', good: '<area href="/riyadh" coords="…" alt="Riyadh branch">' },
  },
  'role-img-alt': {
    en: { simple: 'An element marked as an image has no text alternative.', fix: 'Add aria-label or aria-labelledby that describes the image.' },
    ar: { simple: 'عنصر معرّف كصورة بلا بديل نصي.', fix: 'أضف aria-label أو aria-labelledby يصف الصورة.' },
    example: { bad: '<div role="img" class="chart"></div>', good: '<div role="img" class="chart" aria-label="Sales grew 20% in 2026"></div>' },
  },
  'svg-img-alt': {
    en: { simple: 'An SVG image has no text alternative, so screen readers skip its meaning.', fix: 'Add a <title> inside the SVG, or aria-label on it.' },
    ar: { simple: 'صورة SVG بلا بديل نصي، فيتجاوز قارئ الشاشة معناها.', fix: 'أضف <title> داخل SVG، أو aria-label عليها.' },
    example: { bad: '<svg role="img">…</svg>', good: '<svg role="img" aria-label="Company logo">…</svg>' },
  },
  'object-alt': {
    en: { simple: 'Embedded content has no text alternative.', fix: 'Add text inside the <object> or an aria-label that describes it.' },
    ar: { simple: 'محتوى مضمَّن بلا بديل نصي.', fix: 'أضف نصًا داخل <object> أو aria-label يصفه.' },
    example: { bad: '<object data="map.pdf"></object>', good: '<object data="map.pdf" aria-label="Campus map"></object>' },
  },
  'image-redundant-alt': {
    en: { simple: 'The image text repeats the words next to it, so screen readers say them twice.', fix: 'Shorten the alt text or use alt="" when the nearby text already says it.' },
    ar: { simple: 'نص الصورة يكرر الكلمات المجاورة، فيقرؤها قارئ الشاشة مرتين.', fix: 'اختصر النص البديل أو استخدم alt="" إن كان النص المجاور يكفي.' },
    example: { bad: '<a href="/">Home <img src="home.png" alt="Home"></a>', good: '<a href="/">Home <img src="home.png" alt=""></a>' },
  },
  'color-contrast': {
    groups: ['lowVision', 'colourBlind', 'cognitive'],
    en: { simple: 'The text is too faint against its background, so people with low vision struggle to read it.', fix: 'Darken the text or lighten the background until the ratio is at least 4.5:1 (3:1 for large text).' },
    ar: { simple: 'النص باهت مقارنة بخلفيته، فيصعب على ضعاف البصر قراءته.', fix: 'اجعل لون النص أغمق أو الخلفية أفتح حتى تصل النسبة إلى 4.5:1 على الأقل (3:1 للنص الكبير).' },
    example: { bad: '<p style="color:#999999">Opening hours</p>', good: '<p style="color:#595959">Opening hours</p>' },
  },
  'color-contrast-enhanced': {
    groups: ['lowVision', 'colourBlind'],
    en: { simple: 'The text does not meet the stronger contrast level that helps people with very low vision.', fix: 'Raise the contrast to at least 7:1 (4.5:1 for large text).' },
    ar: { simple: 'النص لا يحقق مستوى التباين الأعلى الذي يساعد من بصرهم ضعيف جدًا.', fix: 'ارفع التباين إلى 7:1 على الأقل (4.5:1 للنص الكبير).' },
    example: { bad: '<p style="color:#767676">Note</p>', good: '<p style="color:#4A4A4A">Note</p>' },
  },
  label: {
    en: { simple: 'This field has no label, so screen reader users do not know what to type.', fix: 'Add a visible <label> linked to the field with for and id.' },
    ar: { simple: 'هذا الحقل بلا تسمية، فلا يعرف مستخدمو قارئ الشاشة ماذا يكتبون.', fix: 'أضف عنصر <label> ظاهرًا مربوطًا بالحقل عبر for وid.' },
    example: { bad: '<input type="email" name="email">', good: '<label for="email">Email address</label>\n<input id="email" type="email" name="email">' },
  },
  'button-name': {
    en: { simple: 'This button has no name, so a screen reader only says “button”.', fix: 'Put text inside the button, or add aria-label for an icon-only button.' },
    ar: { simple: 'هذا الزر بلا اسم، فيقول قارئ الشاشة «زر» فقط.', fix: 'ضع نصًا داخل الزر، أو أضف aria-label للزر الذي فيه أيقونة فقط.' },
    example: { bad: '<button><svg class="icon-search"></svg></button>', good: '<button aria-label="Search"><svg class="icon-search"></svg></button>' },
  },
  'input-button-name': {
    en: { simple: 'An input button has no text, so people cannot tell what it does.', fix: 'Add a value attribute with the button’s action.' },
    ar: { simple: 'زر إدخال بلا نص، فلا يعرف المستخدم ما يفعله.', fix: 'أضف خاصية value تذكر عمل الزر.' },
    example: { bad: '<input type="submit">', good: '<input type="submit" value="Send message">' },
  },
  'select-name': {
    en: { simple: 'This drop-down list has no label.', fix: 'Add a <label> linked to the <select>.' },
    ar: { simple: 'هذه القائمة المنسدلة بلا تسمية.', fix: 'أضف <label> مربوطًا بعنصر <select>.' },
    example: { bad: '<select name="city">…</select>', good: '<label for="city">City</label>\n<select id="city" name="city">…</select>' },
  },
  'aria-input-field-name': {
    en: { simple: 'A custom input has no accessible name.', fix: 'Add aria-label or aria-labelledby to the element.' },
    ar: { simple: 'حقل مخصص بلا اسم يمكن الوصول إليه.', fix: 'أضف aria-label أو aria-labelledby إلى العنصر.' },
    example: { bad: '<div role="combobox"></div>', good: '<div role="combobox" aria-label="Choose a city"></div>' },
  },
  'aria-toggle-field-name': {
    en: { simple: 'A switch or checkbox has no name, so people do not know what it turns on.', fix: 'Add a visible label or aria-label.' },
    ar: { simple: 'مفتاح أو مربع اختيار بلا اسم، فلا يعرف المستخدم ماذا يفعّل.', fix: 'أضف تسمية ظاهرة أو aria-label.' },
    example: { bad: '<div role="switch" aria-checked="false"></div>', good: '<div role="switch" aria-checked="false" aria-label="Dark mode"></div>' },
  },
  'link-name': {
    en: { simple: 'This link has no text, so a screen reader cannot say where it goes.', fix: 'Add link text, or alt text on the image inside the link.' },
    ar: { simple: 'هذا الرابط بلا نص، فلا يستطيع قارئ الشاشة أن يقول إلى أين يذهب.', fix: 'أضف نصًا للرابط، أو نصًا بديلًا للصورة التي بداخله.' },
    example: { bad: '<a href="/about"><img src="arrow.png"></a>', good: '<a href="/about"><img src="arrow.png" alt="About us"></a>' },
  },
  'link-in-text-block': {
    groups: ['colourBlind', 'lowVision'],
    en: { simple: 'A link inside text is shown by colour only, so people who cannot see the colour miss it.', fix: 'Underline links inside text, or make them stand out by more than colour.' },
    ar: { simple: 'رابط داخل النص يتميز باللون فقط، فلا يراه من لا يميز الألوان.', fix: 'ضع خطًا تحت الروابط داخل النص، أو ميّزها بأكثر من اللون.' },
    example: { bad: 'a { color: #2251ff; text-decoration: none; }', good: 'a { color: #2251ff; text-decoration: underline; }' },
  },
  'heading-order': {
    en: { simple: 'Headings skip a level, so the page outline is confusing for screen reader users.', fix: 'Use headings in order: h1, then h2, then h3, without skipping levels.' },
    ar: { simple: 'العناوين تتخطى مستوى، فيصبح ترتيب الصفحة مربكًا لمستخدمي قارئ الشاشة.', fix: 'استخدم العناوين بالترتيب: h1 ثم h2 ثم h3 دون تخطي مستوى.' },
    example: { bad: '<h1>Menu</h1>\n<h4>Breakfast</h4>', good: '<h1>Menu</h1>\n<h2>Breakfast</h2>' },
  },
  'empty-heading': {
    en: { simple: 'A heading has no text, so screen readers announce an empty heading.', fix: 'Add text to the heading or remove it.' },
    ar: { simple: 'عنوان بلا نص، فيعلن قارئ الشاشة عنوانًا فارغًا.', fix: 'أضف نصًا للعنوان أو احذفه.' },
    example: { bad: '<h2></h2>', good: '<h2>Our services</h2>' },
  },
  'page-has-heading-one': {
    en: { simple: 'The page has no main heading, so people cannot quickly find what it is about.', fix: 'Add one <h1> that names the page.' },
    ar: { simple: 'الصفحة بلا عنوان رئيسي، فلا يعرف المستخدم موضوعها بسرعة.', fix: 'أضف عنوان <h1> واحدًا يسمّي الصفحة.' },
    example: { bad: '<div class="title">Contact</div>', good: '<h1>Contact</h1>' },
  },
  'html-has-lang': {
    en: { simple: 'The page does not say its language, so screen readers may read it with the wrong accent.', fix: 'Add a lang attribute to the <html> element.' },
    ar: { simple: 'الصفحة لا تحدد لغتها، فقد يقرؤها قارئ الشاشة بنطق خاطئ.', fix: 'أضف خاصية lang إلى عنصر <html>.' },
    example: { bad: '<html>', good: '<html lang="ar">' },
  },
  'html-lang-valid': {
    en: { simple: 'The page language code is not valid.', fix: 'Use a valid code such as lang="en" or lang="ar".' },
    ar: { simple: 'رمز لغة الصفحة غير صالح.', fix: 'استخدم رمزًا صالحًا مثل lang="en" أو lang="ar".' },
    example: { bad: '<html lang="arabic">', good: '<html lang="ar">' },
  },
  'document-title': {
    groups: ['blind', 'cognitive'],
    en: { simple: 'The page has no title, so people cannot tell tabs and pages apart.', fix: 'Add a short, unique <title> in the <head>.' },
    ar: { simple: 'الصفحة بلا عنوان، فلا يميّز المستخدم بين التبويبات والصفحات.', fix: 'أضف <title> قصيرًا ومميزًا داخل <head>.' },
    example: { bad: '<head></head>', good: '<head><title>Contact – Baseerah</title></head>' },
  },
  region: {
    en: { simple: 'Some content is outside the page landmarks, so screen reader users may miss it.', fix: 'Put all content inside landmarks such as <header>, <main>, <nav> and <footer>.' },
    ar: { simple: 'بعض المحتوى خارج معالم الصفحة، فقد يفوته مستخدمو قارئ الشاشة.', fix: 'ضع كل المحتوى داخل معالم مثل <header> و<main> و<nav> و<footer>.' },
    example: { bad: '<div class="content">…</div>', good: '<main>…</main>' },
  },
  'landmark-one-main': {
    en: { simple: 'The page has no main area, so people cannot jump to the content.', fix: 'Wrap the main content in one <main> element.' },
    ar: { simple: 'الصفحة بلا منطقة رئيسية، فلا يستطيع المستخدم القفز إلى المحتوى.', fix: 'ضع المحتوى الرئيسي داخل عنصر <main> واحد.' },
    example: { bad: '<div id="content">…</div>', good: '<main id="content">…</main>' },
  },
  list: {
    en: { simple: 'A list contains items that are not list items, so screen readers count it wrongly.', fix: 'Put only <li> elements directly inside <ul> and <ol>.' },
    ar: { simple: 'قائمة تحتوي عناصر ليست بنود قائمة، فيعدّها قارئ الشاشة خطأً.', fix: 'ضع عناصر <li> فقط مباشرة داخل <ul> و<ol>.' },
    example: { bad: '<ul><div>Tea</div></ul>', good: '<ul><li>Tea</li></ul>' },
  },
  listitem: {
    en: { simple: 'A list item is not inside a list.', fix: 'Put every <li> inside a <ul> or <ol>.' },
    ar: { simple: 'بند قائمة ليس داخل قائمة.', fix: 'ضع كل <li> داخل <ul> أو <ol>.' },
    example: { bad: '<div><li>Tea</li></div>', good: '<ul><li>Tea</li></ul>' },
  },
  'duplicate-id-aria': {
    en: { simple: 'Two elements share an id that a label points to, so the wrong label may be read.', fix: 'Give every element a unique id.' },
    ar: { simple: 'عنصران يشتركان في id تشير إليه تسمية، فقد تُقرأ التسمية الخطأ.', fix: 'أعطِ كل عنصر id فريدًا.' },
    example: { bad: '<span id="hint">…</span> <span id="hint">…</span>', good: '<span id="hint-email">…</span> <span id="hint-phone">…</span>' },
  },
  'frame-title': {
    en: { simple: 'An embedded frame has no title, so people do not know what it contains.', fix: 'Add a title attribute to the <iframe>.' },
    ar: { simple: 'إطار مضمَّن بلا عنوان، فلا يعرف المستخدم ما بداخله.', fix: 'أضف خاصية title إلى <iframe>.' },
    example: { bad: '<iframe src="map.html"></iframe>', good: '<iframe src="map.html" title="Office location map"></iframe>' },
  },
  'meta-viewport': {
    groups: ['lowVision'],
    en: { simple: 'Zooming is blocked, so people with low vision cannot enlarge the page.', fix: 'Remove user-scalable=no and maximum-scale from the viewport tag.' },
    ar: { simple: 'التكبير ممنوع، فلا يستطيع ضعاف البصر تكبير الصفحة.', fix: 'احذف user-scalable=no وmaximum-scale من وسم viewport.' },
    example: { bad: '<meta name="viewport" content="width=device-width, user-scalable=no">', good: '<meta name="viewport" content="width=device-width, initial-scale=1">' },
  },
  tabindex: {
    en: { simple: 'A positive tabindex changes the keyboard order, so keyboard users jump around the page.', fix: 'Use tabindex="0" or remove it, and order the HTML in reading order.' },
    ar: { simple: 'قيمة tabindex موجبة تغيّر ترتيب لوحة المفاتيح، فيتنقل المستخدم عشوائيًا.', fix: 'استخدم tabindex="0" أو احذفها، ورتّب HTML بترتيب القراءة.' },
    example: { bad: '<button tabindex="3">Pay</button>', good: '<button>Pay</button>' },
  },
  'scrollable-region-focusable': {
    en: { simple: 'A scrolling area cannot be reached with the keyboard, so keyboard users cannot scroll it.', fix: 'Add tabindex="0" to the scrolling area, or put a focusable element inside it.' },
    ar: { simple: 'منطقة قابلة للتمرير لا يُوصل إليها بلوحة المفاتيح، فلا يستطيع المستخدم تمريرها.', fix: 'أضف tabindex="0" للمنطقة، أو ضع داخلها عنصرًا يمكن التركيز عليه.' },
    example: { bad: '<div style="overflow:auto">…</div>', good: '<div style="overflow:auto" tabindex="0" aria-label="Terms">…</div>' },
  },
  'nested-interactive': {
    en: { simple: 'A control is inside another control, so keyboard and screen reader users cannot reach it properly.', fix: 'Do not put buttons or links inside other buttons or links.' },
    ar: { simple: 'عنصر تحكم داخل عنصر تحكم آخر، فلا يصل إليه مستخدم لوحة المفاتيح وقارئ الشاشة بشكل صحيح.', fix: 'لا تضع أزرارًا أو روابط داخل أزرار أو روابط أخرى.' },
    example: { bad: '<button>Buy <a href="/info">info</a></button>', good: '<button>Buy</button> <a href="/info">More info</a>' },
  },
  'aria-hidden-focus': {
    en: { simple: 'Hidden content can still get keyboard focus, so users land on something they cannot see or hear.', fix: 'Remove focusable elements from aria-hidden areas, or add tabindex="-1".' },
    ar: { simple: 'محتوى مخفي ما زال يتلقى تركيز لوحة المفاتيح، فيصل المستخدم إلى شيء لا يراه ولا يسمعه.', fix: 'أزل العناصر القابلة للتركيز من المناطق المخفية بـ aria-hidden، أو أضف tabindex="-1".' },
    example: { bad: '<div aria-hidden="true"><a href="/x">Link</a></div>', good: '<div aria-hidden="true"><a href="/x" tabindex="-1">Link</a></div>' },
  },
  bypass: {
    en: { simple: 'There is no way to skip repeated menus, so keyboard users must tab through them on every page.', fix: 'Add a “Skip to content” link at the top, or use a <main> landmark.' },
    ar: { simple: 'لا توجد طريقة لتخطي القوائم المتكررة، فيمر مستخدم لوحة المفاتيح عليها في كل صفحة.', fix: 'أضف رابط «تخطَّ إلى المحتوى» في الأعلى، أو استخدم معلم <main>.' },
    example: { bad: '<body><nav>…</nav>', good: '<body><a href="#main">Skip to content</a><nav>…</nav><main id="main">' },
  },
  'video-caption': {
    groups: ['deaf'],
    en: { simple: 'The video has no captions, so deaf and hard-of-hearing people miss what is said.', fix: 'Add a captions track to the video.' },
    ar: { simple: 'الفيديو بلا ترجمة نصية، فيفوت الصم وضعاف السمع ما يُقال.', fix: 'أضف مسار ترجمة نصية للفيديو.' },
    example: { bad: '<video src="intro.mp4"></video>', good: '<video src="intro.mp4"><track kind="captions" src="intro.vtt" srclang="en"></video>' },
  },
  'aria-required-attr': {
    en: { simple: 'A custom control is missing information that screen readers need, such as its state.', fix: 'Add the ARIA attributes its role requires, such as aria-checked for a checkbox.' },
    ar: { simple: 'عنصر تحكم مخصص تنقصه معلومات يحتاجها قارئ الشاشة، مثل حالته.', fix: 'أضف خصائص ARIA التي يتطلبها دوره، مثل aria-checked لمربع الاختيار.' },
    example: { bad: '<div role="checkbox">Remember me</div>', good: '<div role="checkbox" aria-checked="false">Remember me</div>' },
  },
  'aria-valid-attr-value': {
    en: { simple: 'An ARIA attribute has a wrong value, so screen readers get wrong information.', fix: 'Use an allowed value, for example aria-expanded="true" or "false".' },
    ar: { simple: 'خاصية ARIA قيمتها خاطئة، فيتلقى قارئ الشاشة معلومات خاطئة.', fix: 'استخدم قيمة مسموحة، مثل aria-expanded="true" أو "false".' },
    example: { bad: '<button aria-expanded="yes">Menu</button>', good: '<button aria-expanded="false">Menu</button>' },
  },
};

/** Guidance for one rule in the given language, falling back to axe-core's own text for rules not listed above. */
export function guidanceFor(rule, lang = 'en') {
  const entry = RULES[rule.id];
  const text = entry ? (entry[lang] ?? entry.en) : null;
  return {
    known: Boolean(entry),
    groups: entry?.groups ?? AREA_GROUPS[rule.category] ?? AREA_GROUPS.other,
    simple: text?.simple ?? rule.description ?? '',
    fix: text?.fix ?? rule.help ?? '',
    example: entry?.example ?? null,
  };
}

export function hasGuidance(ruleId) {
  return Object.hasOwn(RULES, ruleId);
}