// The introduction of each category page: what the tools in it do and what to look at when control over the
// data matters. General guidance only: facts about single tools, owners or countries belong in data/, with a source.
export const CATEGORY_INTROS: Record<string, string> = {
  // Websites & commerce
  cms: 'A content management system holds your texts, media and often your visitors’ form entries. Software you install yourself runs wherever you host it; with a hosted website builder, the provider decides where the site lives and how much of it you can take with you.',
  ecommerce:
    'A shop system knows your customers, their addresses and everything they order, and the apps around it often get a copy. Check who runs the platform itself, then each add-on, and whether products, orders and customers can be exported.',
  hosting:
    'Whoever runs the servers under your website or application is in the chain of everything built on them. Both the country of the data centre and the country of the company behind it count, and the two are often not the same.',
  dns: 'Registrars and DNS providers decide where your domain name points. They store little content, but whoever controls the domain controls where your website and email go, so operator and owner matter more here than data location.',
  consent:
    'A consent tool runs on your site to ask visitors what they agree to and to record the answer. If it loads from the provider’s servers, the provider can see visits even when a visitor declines everything; some tools can run on your own server.',
  shipping:
    'Carriers and shipping platforms need names, addresses and parcel contents to do their work. Software that sits between shop and carrier sees the shipments of all your customers, so it deserves the same look as the shop itself.',
  maps: 'An embedded map or an address search sends your visitors’ requests, and often their position, to the map provider. Some providers offer map data that you can serve yourself, which keeps those requests with you.',
  certificates:
    'A certificate authority vouches for your website’s identity. It does not see your traffic, but browsers must trust it and it can revoke a certificate, so the question here is whom you depend on, less where data is stored.',
  accessibility:
    'Accessibility tools are either scanners that check your pages or widgets that run on them. A widget loads for every visitor and may store their settings, so it matters who serves it.',
  'fonts-media':
    'Fonts and images loaded from another company’s server tell that company who visits your site. Many fonts may be hosted on your own server instead; for image delivery, check which countries the provider and its network are in.',
  analytics:
    'Analytics tools record what people do on your website or in your app, sometimes down to single clicks. Software you run yourself keeps these records with you; with a service, they sit with its operator and everyone who can compel it.',

  // Email & communication
  mailbox:
    'Your mailbox holds years of correspondence and is the key to resetting most other accounts. Look at who runs the service, where the mail is stored and whether the provider can read it.',
  'email-client':
    'An email client is the app you read your mail with. Some connect straight to your provider, others pass messages through servers of their own, which adds a second company that can see them.',
  'email-sending':
    'Newsletter and delivery services hold your subscriber lists and see every message they send, including password resets and invoices. The contacts usually belong to people who never chose the provider, so its location and owner matter.',
  messaging:
    'Messengers differ most in what the provider can see. End-to-end encryption protects the content, but who talks to whom and when often stays visible. Some servers can be run by yourself, which moves that knowledge to you.',
  video:
    'Video meetings carry conversations that would otherwise stay in a room, and recordings keep them. Check where calls are routed and recordings stored, and who provides extras such as transcription.',
  telephony:
    'Phone systems and contact centres handle call records, numbers and often recordings. Look at who runs the service and who owns it, where recordings are kept, and which other companies carry or process the calls.',
  social:
    'On a social network you reach people on someone else’s terms: the operator holds the account, the audience and the posts. Share buttons and embeds extend that to visitors of your own website.',

  // Workplace & collaboration
  'cloud-storage':
    'Cloud storage collects what an organisation writes down, from drafts to contracts. Look at who holds the encryption keys, where the files are stored and whether you could run the same software yourself.',
  office:
    'Office suites hold most of an organisation’s documents, and the formats they use decide how easily you can leave. Some run on your own computer or server, others only in the provider’s cloud.',
  'project-management':
    'Project tools show what an organisation is working on, who does it and what is late. The data looks harmless one task at a time, but together with attachments and comments it gives a full picture.',
  knowledge:
    'Wikis and knowledge bases collect what a team knows, including things nobody would send by email. Check the export before you start: pages and their links are tedious to move once there are many.',
  search:
    'A search engine sees what you are curious or worried about, often before anyone else does. Look at who runs it, whether searches are tied to an account or address, and whether results come from its own index or from a larger provider that also receives the query.',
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

  // Sales, marketing & people
  erp: 'An ERP system runs purchasing, stock, production and accounts in one place, and replacing it takes a long time. Look at whether you can run it on your own servers, and who controls the vendor you would be tied to.',
  crm: 'A CRM holds what you know about your customers and what your sales team thinks of them. Connected tools often copy that data, so look at the operator, its owners and the providers it passes data to.',
  marketing:
    'Marketing tools range from social media planners to automation platforms, and many of them build profiles of people. The more data a tool combines, the more it matters who owns it and which laws reach it.',
  advertising:
    'Advertising platforms follow people across websites and apps to decide which ad they see. A tag on your site reports your visitors to them, often before anything is bought, so look at who receives that data and what else the owner does with it.',
  'media-assets':
    'An asset library holds the images, videos and brand files that everything else is made from, sometimes before they are public. Check where the originals are stored, who can open them, and whether files and their descriptions can be exported together.',
  hr: 'HR and payroll systems hold salaries, bank details, sick days and reviews. Your staff cannot choose the provider themselves, so check who runs it, where records are stored and which other companies are involved.',
  recruiting:
    'Recruiting tools store applications, interview notes and sometimes background checks of people who may never work for you. Look at where this data is kept and which companies process it on the way.',
  support:
    'Help desks and live chats receive whatever customers decide to send: order numbers, screenshots, even passwords. The operator can usually read all of it, so its location and owners matter.',

  // Finance
  payments:
    'Payment providers see who pays whom, how much and for what. A payment often passes through several companies, and a provider that stops serving you stops your income, so sanctions and ownership count here as well.',
  accounting:
    'Accounting and tax tools know your income, your suppliers and your bank account. Records are often needed for years, so look at export formats along with the operator’s country and the data location.',
  banking:
    'Banks and investment services hold money as well as data. Losing access can stop your business, so look at who operates and owns them, and at sanctions and restriction listings.',

  // IT, security & development
  developer:
    'Developer tools hold source code, access keys and the path by which software reaches its users. A provider that can change a build can change the product, so look at who controls it and whether you can run it yourself.',
  monitoring:
    'Logs and error reports often contain more personal data than intended: addresses, user ids, parts of requests. Monitoring tools collect them from every system, so it matters where they are stored and who runs the service.',
  identity:
    'Login services and password managers open the door to everything else. If such a service fails or is ordered to act, every connected system is affected. Look at owner, encryption and whether you can run it yourself.',
  security:
    'Security tools often need deep access to do their work: some read mail, others inspect traffic or run on every device. That makes the vendor’s owner and home country matter as much as the product’s features.',
  'it-management':
    'Device management and remote monitoring tools can install software and change settings on every computer they manage. Whoever controls the vendor controls that channel, even if little data is stored there.',
  devices:
    'The browser and the operating system sit beneath everything else you use and update themselves from the vendor’s servers. Check who decides about those updates, what is sent back by default, and whether accounts and sync are optional.',
  data: 'Data warehouses, pipelines and reporting tools bring together what is otherwise spread over many systems. The result is often the most complete copy of your data, so look closely at where it is stored.',
  automation:
    'Automation platforms connect other tools, and to do so they hold access to all of them. Data from each connected service passes through the platform, so its operator and location count for every workflow.',
  ai: 'AI assistants and model services receive whatever you type or upload. Many products pass requests on to another company’s model, while open models can run on your own hardware. Check who runs the model and what is kept.',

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
  insurance:
    'Broker and agency systems hold policies, claims and details about clients’ health and property. Look at who operates the system, who owns the vendor and how client files can be moved.',
};
