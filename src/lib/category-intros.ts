// The introduction of each category page: what the tools in it do and what to look at when control over the
// data matters. General guidance only: facts about single tools, owners or countries belong in data/, with a source.
export const CATEGORY_INTROS: Record<string, string> = {
  // Hosting & infrastructure
  hosting:
    'Whoever runs the servers under your website or application is in the chain of everything built on them. Both the country of the data centre and the country of the company behind it count, and the two are often not the same.',
  servers:
    'Servers and data centres are the ground everything else stands on. With a rented server you install the software yourself, but the provider still holds the hardware, the network and the disks, so its country and owner reach whatever runs there.',
  cloud:
    'Cloud platforms run applications, databases and storage for you, and the services offered on top make moving away harder over time. Look at where data is kept, who owns the provider, and whether the same services exist elsewhere.',
  cdn: 'A content delivery network sits between your site and every visitor and often decrypts the traffic on the way. It sees who visits what, even if your server stands elsewhere, so check where it terminates connections and who controls it.',
  dns: 'Registrars and DNS providers decide where your domain name points. They store little content, but whoever controls the domain controls where your website and email go, so operator and owner matter more here than data location.',
  certificates:
    'A certificate authority vouches for your website’s identity. It does not see your traffic, but browsers must trust it and it can revoke a certificate, so the question here is whom you depend on, less where data is stored.',
  identity:
    'Login services open the door to everything connected to them. If such a service fails or is ordered to act, every connected system is affected. Look at the owner, where accounts are stored and whether you can run it yourself.',
  'email-security':
    'Email security services read incoming and outgoing mail to filter spam and phishing or to check where messages come from. That means a second company sees your correspondence, so its owner and location matter as much as the mailbox provider’s.',
  security:
    'Security tools often need deep access to do their work: some read mail, others inspect traffic or run on every device. That makes the vendor’s owner and home country matter as much as the product’s features.',
  privacy:
    'Consent and compliance tools record what visitors agreed to and how an organisation handles personal data. A consent banner loaded from the provider’s servers can see visits even when a visitor declines everything, and compliance records show where your data goes.',

  // Workplace & people
  'cloud-storage':
    'Cloud storage collects what an organisation writes down, from drafts to contracts. Look at who holds the encryption keys, where the files are stored and whether you could run the same software yourself.',
  office:
    'Office suites hold most of an organisation’s documents, and the formats they use decide how easily you can leave. Some run on your own computer or server, others only in the provider’s cloud.',
  'project-management':
    'Project tools show what an organisation is working on, who does it and what is late. The data looks harmless one task at a time, but together with attachments and comments it gives a full picture.',
  knowledge:
    'Wikis and knowledge bases collect what a team knows, including things nobody would send by email. Check the export before you start: pages and their links are tedious to move once there are many.',
  design:
    'Design tools and whiteboards hold unreleased products and ideas. File formats are often tied to one vendor, so besides owner and location, look at what you can export and open elsewhere.',
  'e-signature':
    'Signature services hold signed contracts and proof of who signed them. You may need that proof for years, so look at who runs the service, where documents are kept and how you get them out again.',
  translation:
    'Translation tools see every text you give them, including those you would not publish. Check whether the translation itself is done by another provider, and where texts are stored or reused.',
  forms:
    'Forms and surveys collect answers from people who trust you, not your provider. Depending on the question, these can be sensitive, so it matters where responses are stored and who can read them.',
  scheduling:
    'Booking and time-tracking tools know who meets whom and who worked when. Booking pages are often connected to a calendar, which can give the provider a view of far more than the appointments it makes.',
  hr: 'HR and payroll systems hold salaries, bank details, sick days and reviews. Your staff cannot choose the provider themselves, so check who runs it, where records are stored and which other companies are involved.',
  recruiting:
    'Recruiting tools store applications, interview notes and sometimes background checks of people who may never work for you. Look at where this data is kept and which companies process it on the way.',

  // E-commerce & shipping
  ecommerce:
    'A shop system knows your customers, their addresses and everything they order, and the apps around it often get a copy. Check who runs the platform itself, then each add-on, and whether products, orders and customers can be exported.',
  marketplaces:
    'On a marketplace the operator stands between you and your buyers: it holds the listings, the orders and the customer relationship, and sets the rules for both sides. Check who runs it and who owns it, and what you keep if you leave.',
  'product-data':
    'Product information and order systems hold your catalogue, prices and every order across all channels. They feed shops and marketplaces, so a provider that stops serving you stops all of them at once.',
  'parcel-delivery':
    'Carriers need names, addresses and parcel contents to deliver. Each carrier also learns who buys from whom, and pickup points add the shop on the corner to that chain.',
  shipping:
    'Carriers and shipping platforms need names, addresses and parcel contents to do their work. Software that sits between shop and carrier sees the shipments of all your customers, so it deserves the same look as the shop itself.',
  fulfilment:
    'Warehouse and fulfilment providers hold your stock and pack your orders, so they see every customer address and have your goods in their hands. Look at who runs the warehouse software and where the order data is kept.',

  // Marketing & sales
  analytics:
    'Analytics tools record what people do on your website or in your app, sometimes down to single clicks. Software you run yourself keeps these records with you; with a service, they sit with its operator and everyone who can compel it.',
  crm: 'A CRM holds what you know about your customers and what your sales team thinks of them. Connected tools often copy that data, so look at the operator, its owners and the providers it passes data to.',
  marketing:
    'Marketing tools range from social media planners to automation platforms, and many of them build profiles of people. The more data a tool combines, the more it matters who owns it and which laws reach it.',
  newsletters:
    'Newsletter services hold your subscriber lists and see every message you send. The contacts belong to people who never chose the provider, so its location and owner matter.',
  support:
    'Help desks and live chats receive whatever customers decide to send: order numbers, screenshots, even passwords. The operator can usually read all of it, so its location and owners matter.',
  'social-media':
    'Social media planners, SEO tools and link shorteners connect to your accounts and see what you publish before anyone else. Share buttons and shortened links can also report your visitors to the provider.',
  advertising:
    'Advertising platforms follow people across websites and apps to decide which ad they see. A tag on your site reports your visitors to them, often before anything is bought, so look at who receives that data and what else the owner does with it.',
  reviews:
    'Review tools collect what customers say about you, often with names and order details, and decide how it is shown. Look at who runs the platform, who owns it, and whether you can take the reviews with you.',

  // Websites & content
  cms: 'A content management system holds your texts, media and often your visitors’ form entries. Software you install yourself runs wherever you host it; with a hosted website builder, the provider decides where the site lives and how much of it you can take with you.',
  'site-builders':
    'With a website builder the provider hosts the site and decides how much of it you can take with you. Landing pages and popups often collect visitors’ details as well, so look at where those entries are stored.',
  'fonts-media':
    'Fonts and images loaded from another company’s server tell that company who visits your site. Many fonts may be hosted on your own server instead; for image delivery, check which countries the provider and its network are in.',
  maps: 'An embedded map or an address search sends your visitors’ requests, and often their position, to the map provider. Some providers offer map data that you can serve yourself, which keeps those requests with you.',
  accessibility:
    'Accessibility tools are either scanners that check your pages or widgets that run on them. A widget loads for every visitor and may store their settings, so it matters who serves it.',
  'site-search':
    'Site search sends what your visitors type to the search provider, along with what they click. Some tools index your pages on their servers, others run on your own; check which one you are choosing.',
  forums:
    'Forums keep years of public and private conversation and the accounts of everyone who joined. Software you install yourself keeps it with you; with a hosted forum, check who runs it and whether posts and members can be exported.',

  // Business & finance
  payments:
    'Payment providers see who pays whom, how much and for what. A payment often passes through several companies, and a provider that stops serving you stops your income, so sanctions and ownership count here as well.',
  bnpl: 'Buy-now-pay-later providers check the buyer’s credit and hold the debt, so they learn what people buy and how they pay it off. Look at who owns them and which authority supervises them.',
  billing:
    'Billing services keep your customers, prices and invoices, and a merchant of record even sells in your name. Changing provider can mean moving every subscription, so check the operator, the owner and the export.',
  pos: 'Tills and card terminals record every sale in a shop or restaurant, and many depend on the provider’s cloud to work at all. If the provider stops, so does the checkout, so look at who runs it and who owns it.',
  accounting:
    'Accounting and tax tools know your income, your suppliers and your bank account. Records are often needed for years, so look at export formats along with the operator’s country and the data location.',
  erp: 'An ERP system runs purchasing, stock, production and accounts in one place, and replacing it takes a long time. Look at whether you can run it on your own servers, and who controls the vendor you would be tied to.',
  banking:
    'Banks and insurers hold money, contracts and personal details. Losing access can stop a business, so look at who operates and owns the service, and at sanctions and restriction listings.',

  // IT, data & AI
  ai: 'AI assistants and model services receive whatever you type or upload. Many products pass requests on to another company’s model, while open models can run on your own hardware. Check who runs the model and what is kept.',
  monitoring:
    'Logs and error reports often contain more personal data than intended: addresses, user ids, parts of requests. Monitoring tools collect them from every system, so it matters where they are stored and who runs the service.',
  'developer-apis':
    'Email and messaging APIs send password resets, invoices and text messages on behalf of your application. They see the recipients and usually the content, so look at where messages are processed and who runs the service.',
  'it-management':
    'Device management and remote monitoring tools can install software and change settings on every computer they manage. Whoever controls the vendor controls that channel, even if little data is stored there.',
  data: 'Data warehouses, pipelines and reporting tools bring together what is otherwise spread over many systems. The result is often the most complete copy of your data, so look closely at where it is stored.',
  automation:
    'Automation platforms connect other tools, and to do so they hold access to all of them. Data from each connected service passes through the platform, so its operator and location count for every workflow.',

  // Communication & media
  mailbox:
    'Your mailbox holds years of correspondence and is the key to resetting most other accounts. Look at who runs the service, where the mail is stored and whether the provider can read it.',
  messaging:
    'Messengers differ most in what the provider can see. End-to-end encryption protects the content, but who talks to whom and when often stays visible. Some servers can be run by yourself, which moves that knowledge to you.',
  video:
    'Video meetings carry conversations that would otherwise stay in a room, and recordings keep them. Check where calls are routed and recordings stored, and who provides extras such as transcription.',
  streaming:
    'Video and music platforms know what you watch and listen to, and creators depend on them to reach their audience. Look at who runs the platform, who owns it and what you can take with you.',
  social:
    'On a social network you reach people on someone else’s terms: the operator holds the account, the audience and the posts. Look at who runs it, who owns it and which laws reach it.',
  telephony:
    'Phone systems and contact centres handle call records, numbers and often recordings. Look at who runs the service and who owns it, where recordings are kept, and which other companies carry the calls.',

  // Personal software
  devices:
    'The browser and the operating system sit beneath everything else you use and update themselves from the vendor’s servers. Check who decides about those updates, what is sent back by default, and whether accounts and sync are optional.',
  search:
    'A search engine sees what you are curious or worried about, often before anyone else does. Look at who runs it, whether searches are tied to an account or address, and whether results come from its own index or from a larger provider that also receives the query.',
  developer:
    'Developer tools hold source code, access keys and the path by which software reaches its users. A provider that can change a build can change the product, so look at who controls it and whether you can run it yourself.',
  passwords:
    'A password manager holds the keys to every other account. Look at whether the vault is encrypted on your device, who runs the sync server, and whether you can run it yourself or keep the vault offline.',
  vpn: 'A VPN or antivirus sees everything your device sends or opens. You move trust from your network to the provider, so its owner and the country it answers to count more than its speed.',
  'email-client':
    'An email client is the app you read your mail with. Some connect straight to your provider, others pass messages through servers of their own, which adds a second company that can see them.',
  'smart-home':
    'A smart-home platform sits between you and every device it connects: it hears what you say to it, knows which devices you own and when you are home. Look at who runs the cloud behind it, where that data is stored, and whether the hub works without the vendor’s servers.',
  'media-software':
    'Players and editors run on your own device, so the main questions are who develops them, where updates and any cloud features come from, and which accounts or online services they ask for.',

  // Industry software
  healthcare:
    'Medical records are among the most sensitive data there are, and patients rarely choose the software their practice uses. Look at who operates it, where records are stored and which laws reach them.',
  legal:
    'Law firms and boards owe confidentiality to their clients and companies, and their software holds exactly what that covers. Check whether a foreign law could compel the provider, its owner or its hosting company.',
  education:
    'Schools and universities use software on behalf of pupils and students, many of them minors. Learning results and messages stay stored for years, so look at operator, owner and data location.',
  'real-estate':
    'Property software keeps tenant records, bank details, contracts and viewing appointments. Check who runs the service and where its data is stored, and whether you can take contracts and accounts with you.',
  construction:
    'Building plans, 3D models and site records show how a building is made, long after it is finished. Look at file formats and export as well as at who controls the vendor and where project files are stored.',
  mining:
    'Mine planning and geological tools hold deposit models and production plans of high commercial value. Much of this software runs on your own computers, where the vendor’s licence terms and owner matter more than data location.',
  hospitality:
    'Booking, ordering and point-of-sale systems know who stays, eats or trains where, and how they pay. Platforms between you and your guests hold that relationship, so check who owns them and what you can export.',
  automotive:
    'Dealer software handles customer enquiries, vehicle stock and parts orders. Since sales depend on it daily, look at who owns the vendor and where customer data is stored.',
  government:
    'Public bodies hold data about citizens, who usually cannot choose which software is used for it. That makes it all the more important who operates the software and whose laws can reach it.',
  nonprofit:
    'Donation and membership tools know who supports which cause, which can reveal beliefs and political views. Check who operates the service, who processes the payments and where donor records are kept.',
};
