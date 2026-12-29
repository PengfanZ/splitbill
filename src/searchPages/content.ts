import type { AppLocale } from '../i18n/localization'

type Section = { title: string; text: string }

export type SearchPage = {
  /** The address under the app's own, ending in a slash. */
  path: string
  locale: AppLocale
  title: string
  description: string
  heading: string
  intro: string
  example: {
    heading: string
    intro: string
    columns: string[]
    rows: string[][]
    /** What Tally works out from the rows. searchPages.test.tsx recomputes it with the app's own code. */
    resultHeading: string
    results: string[]
    note: string
  }
  stepsHeading: string
  steps: Section[]
  detailsHeading: string
  details: Section[]
  questionsHeading: string
  questions: Section[]
}

/**
 * Pages for people searching for one particular kind of split. Each one needs something of its own to say: search
 * engines treat near-copies that only swap a keyword as spam. Claims must match what Tally does today.
 */
export const SEARCH_PAGES: readonly SearchPage[] = [
  {
    path: 'split-trip-expenses/',
    locale: 'en',
    title: 'Split Trip Expenses With Friends, No Account Needed | Tally',
    description: 'Track who paid for what on a group trip, in more than one currency, and see who owes whom. Free, in your browser, with no app to install and no account.',
    heading: 'Split trip expenses with friends',
    intro: 'On a group trip, one person books the apartment, another pays for dinner, and nobody remembers the taxi. Tally keeps the list and works out who should pay whom at the end. It runs in your browser, so nobody has to install an app or make an account.',
    example: {
      heading: 'Example: four friends in Lisbon',
      intro: 'Maya, Jordan, and Sam each pay for something, and Priya pays for nothing. Everyone but Maya goes to the museum.',
      columns: ['Expense', 'Paid by', 'Split between'],
      rows: [
        ['Apartment, $640.00', 'Maya', 'All four, $160.00 each'],
        ['Dinner, €90.00 ($100.00)', 'Jordan', 'All four, $25.00 each'],
        ['Museum tickets, $45.00', 'Sam', 'Jordan, Sam, Priya, $15.00 each'],
      ],
      resultHeading: 'Three payments settle the whole trip',
      results: ['Jordan pays Maya $100.00', 'Sam pays Maya $155.00', 'Priya pays Maya $200.00'],
      note: 'The dinner was entered in euros at a rate of 0.90 euros to the dollar.',
    },
    stepsHeading: 'How to split a trip in Tally',
    steps: [
      { title: 'Create an activity for the trip', text: 'Give it a name and add your friends. They don’t need to do anything yet.' },
      { title: 'Add each expense when someone pays', text: 'Enter the amount and who paid, then pick who took part. Leave out anyone who skipped the museum.' },
      { title: 'Share a live link if others want to add expenses', text: 'Friends open the link on their own phones and add or edit expenses in the same list.' },
      { title: 'Settle up at the end', text: 'Tally adds everything up and suggests who should pay whom. Record each payment as it happens.' },
    ],
    detailsHeading: 'Made for the messy parts of a trip',
    details: [
      { title: 'Several currencies', text: 'Enter an expense in the currency you paid in. Tally can fetch the day’s exchange rate, or you can type the rate your bank gave you. It supports 15 currencies, including dollars, euros, pounds, and yen.' },
      { title: 'Not everyone joins everything', text: 'Split each expense between only the people who took part, or enter an exact amount for each person.' },
      { title: 'Patchy signal', text: 'Trips saved in your browser open without a connection once Tally has loaded. A shared trip needs a connection to sync with everyone else.' },
    ],
    questionsHeading: 'Questions about splitting a trip',
    questions: [
      { title: 'Does everyone on the trip need the app?', text: 'No. One person can keep the list for the whole group. If others want to add expenses, they open your live link in a browser.' },
      { title: 'Should we settle up during the trip or at the end?', text: 'Either works. Settling once at the end usually means fewer payments, because debts in both directions cancel out first.' },
      { title: 'Does Tally send the money?', text: 'No. Tally works out the amounts and records payments. You pay each other however you normally do.' },
    ],
  },
  {
    path: 'split-restaurant-bill/',
    locale: 'en',
    title: 'Split a Restaurant Bill by Item, With Tax and Tip | Tally',
    description: 'Take a photo of the receipt, assign each dish to whoever ate it, and share tax and tip fairly. Free, in your browser, with no app to install and no account.',
    heading: 'Split a restaurant bill by item',
    intro: 'Splitting the check evenly is quick, but it’s unfair when one person had a salad and another had the salmon. Tally splits a bill dish by dish and shares the tax and tip in proportion to what each person ordered. It runs in your browser, with no app to install and no account.',
    example: {
      heading: 'Example: dinner for three',
      intro: 'The food comes to $64.00, with $5.12 of tax and a 20% tip of $12.80. The total is $81.92.',
      columns: ['Dish', 'Price', 'Who had it'],
      rows: [
        ['Margherita pizza', '$24.00', 'Maya and Jordan'],
        ['Green salad', '$12.00', 'Maya'],
        ['Grilled salmon', '$28.00', 'Sam'],
      ],
      resultHeading: 'What each person owes',
      results: ['Maya: $30.72', 'Jordan: $15.36', 'Sam: $35.84'],
      note: 'An even split would be about $27.31 each, so Jordan would pay nearly $12 too much.',
    },
    stepsHeading: 'How to split a receipt in Tally',
    steps: [
      { title: 'Create an activity and add who was there', text: 'Name it after the dinner and type in your friends’ names.' },
      { title: 'Add the receipt', text: 'Take a photo or choose one from your library. Tally reads the dishes, tax, and charges.' },
      { title: 'Check what it read', text: 'Fix any name or amount. Tally warns you when the lines don’t add up to the printed total.' },
      { title: 'Say who had what', text: 'Go through the dishes and pick one or more people for each. A shared dish is divided equally between them.' },
      { title: 'Choose who paid', text: 'See each person’s food, tax, and tip, then save. Tally keeps track of who owes the person who paid.' },
    ],
    detailsHeading: 'How tax and tip are shared',
    details: [
      { title: 'In proportion to the food', text: 'Someone who ordered twice as much pays twice as much of the tax and tip. This is what the example above does.' },
      { title: 'Or equally', text: 'You can divide a charge equally between the diners instead, which suits a flat cover charge.' },
      { title: 'A tip that isn’t on the receipt', text: 'Add it as a percentage of the food. If the receipt already includes a tip, Tally uses that one.' },
    ],
    questionsHeading: 'Questions about splitting a bill',
    questions: [
      { title: 'What happens to the photo?', text: 'It is compressed and sent to an AI model provider that doesn’t retain it, only to read the receipt. Tally doesn’t store the photo.' },
      { title: 'What if the photo can’t be read?', text: 'Try a clearer photo, or add the bill as a normal expense and enter what each person owes. Receipt scanning also has usage limits, so it can be briefly unavailable.' },
      { title: 'Can we just split the bill evenly?', text: 'Yes. Add an expense with the total and split it equally, between everyone or only some of the group.' },
    ],
  },
  {
    path: 'split-bills-with-roommates/',
    locale: 'en',
    title: 'Split Rent and Bills With Roommates, Free | Tally',
    description: 'Keep rent, utilities, internet, and groceries in one shared list, and see which roommate owes whom. Free, in your browser, with no account for anyone.',
    heading: 'Split rent and bills with roommates',
    intro: 'Rent comes from one account, electricity from another, and someone always buys the dish soap. Tally puts it all in one shared list and shows who owes whom, so you make a couple of transfers instead of one for every bill. It’s free, and none of you needs an account.',
    example: {
      heading: 'Example: one month in a three-bedroom apartment',
      intro: 'Maya has the largest room, so the rent isn’t split evenly. The groceries were only for Maya and Sam.',
      columns: ['Bill', 'Paid by', 'Split'],
      rows: [
        ['Rent, $2,400.00', 'Maya', 'Maya $900.00, Jordan $800.00, Sam $700.00'],
        ['Electricity, $96.00', 'Jordan', 'All three, $32.00 each'],
        ['Internet, $60.00', 'Sam', 'All three, $20.00 each'],
        ['Groceries, $75.00', 'Sam', 'Maya and Sam, $37.50 each'],
      ],
      resultHeading: 'Two payments settle the month',
      results: ['Jordan pays Maya $756.00', 'Sam pays Maya $654.50'],
      note: 'What Jordan and Sam already paid for electricity, internet, and groceries is taken off their share of the rent.',
    },
    stepsHeading: 'How to set it up',
    steps: [
      { title: 'Create one activity for your home', text: 'Add your roommates by name.' },
      { title: 'Share a live link', text: 'Everyone can open the same list on their own phone and add what they paid.' },
      { title: 'Add bills as they come in', text: 'Split utilities equally, and enter exact amounts for rent when rooms cost different amounts.' },
      { title: 'Settle up on a day you agree on', text: 'Once a month works for most homes. Record the payments in Tally and carry on with the same list.' },
    ],
    detailsHeading: 'Good to know',
    details: [
      { title: 'Uneven rent', text: 'Agree on what each room costs, then enter each person’s share as an exact amount. Tally doesn’t split by percentage or room size.' },
      { title: 'Repeating bills', text: 'Tally doesn’t add bills by itself, so someone enters the rent each month.' },
      { title: 'Where the money goes', text: 'Put bills in categories to see what you spend on groceries or utilities, and export the list as a spreadsheet file.' },
    ],
    questionsHeading: 'Questions about sharing a home',
    questions: [
      { title: 'Who can see our expenses?', text: 'Your list stays in your browser until you share it. After that, anyone with the live link can see and edit it, so send it only to your roommates.' },
      { title: 'What if someone moves out?', text: 'Settle up with them, then remove them from the activity. Past bills keep their name, and new ones leave them out.' },
      { title: 'Is there a limit on how many bills we can add for free?', text: 'There is no paid plan and no daily limit. A shared list can hold up to 1,000 expenses.' },
    ],
  },
  {
    path: 'zh/',
    locale: 'zh-CN',
    title: 'Tally：免费在线 AA 分账工具，无需注册和下载',
    description: '旅行、聚餐、合租 AA 分账，打开网页就能用。记录谁付了钱，自动算清谁该付给谁。免费，无需注册，也不用下载 App，支持多币种。',
    heading: '免费在线 AA 分账工具',
    intro: '和朋友旅行、聚餐或合租，最麻烦的是最后算账。Tally 帮你记下谁付了钱、哪些人参与，再算清谁该付给谁。打开网页就能用，不用注册，也不用下载 App。',
    example: {
      heading: '例子：四个人的周末旅行',
      intro: '小林、小陈、小周各付了一笔，小吴没有付款。小林没有坐包车。',
      columns: ['支出', '谁付的', '怎么分'],
      rows: [
        ['民宿 ¥1,200.00', '小林', '四人平分，每人 ¥300.00'],
        ['晚餐 ¥480.00', '小陈', '四人平分，每人 ¥120.00'],
        ['包车 ¥300.00', '小周', '小陈、小周、小吴，每人 ¥100.00'],
      ],
      resultHeading: '三笔转账就能结清',
      results: ['小陈付给小林 ¥40.00', '小周付给小林 ¥220.00', '小吴付给小林 ¥520.00'],
      note: '每个人已经付过的钱会先抵扣，所以不用一笔一笔互相转。',
    },
    stepsHeading: '怎么用 Tally 分账',
    steps: [
      { title: '创建一个活动', text: '写上名称，比如“周末旅行”，再添加朋友的名字。' },
      { title: '有人付款时记一笔', text: '输入金额和付款人，选择参与的人。没参加的人不用分摊。' },
      { title: '需要一起记账时分享实时链接', text: '朋友在自己的手机浏览器里打开链接，就能添加和修改支出。' },
      { title: '最后结算', text: 'Tally 会汇总所有支出，并建议谁该付给谁。付完后记录一下就好。' },
    ],
    detailsHeading: '适合这些场景',
    details: [
      { title: '旅行', text: '出国时可以直接输入当地货币的金额，用当日汇率换算，也可以自己填写汇率。支持人民币、美元、欧元、日元、港币等 15 种货币。' },
      { title: '聚餐', text: '拍下小票，把每道菜分给吃的人，税和小费按各自点的菜的金额分摊。也可以直接平分总价。' },
      { title: '合租', text: '房租、水电和网费记在同一个活动里。房间价格不同的话，可以输入每个人应付的具体金额。' },
    ],
    questionsHeading: '常见问题',
    questions: [
      { title: 'Tally 免费吗？', text: '免费，没有付费版本，源代码也在 GitHub 上公开。' },
      { title: '朋友需要注册或下载吗？', text: '都不需要。你可以一个人记账，也可以把实时链接发给朋友一起记。' },
      { title: '数据保存在哪里？', text: '默认只保存在你的浏览器里。分享实时链接后，拿到链接的人都可以查看和修改这个活动，所以只发给一起分账的人。使用小票识别等 AI 功能时，内容会发送给 AI 服务处理。' },
      { title: 'Tally 会帮我转账吗？', text: '不会。Tally 只负责计算和记录，你们可以用微信、支付宝或其他习惯的方式付款。' },
    ],
  },
]
