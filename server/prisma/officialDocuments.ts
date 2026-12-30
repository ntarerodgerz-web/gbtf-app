import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const faithVersion = "jotform-250985670155565";
export const faithBody = readFileSync(path.join(root, "src/content/statementOfFaith.txt"), "utf8");

export const officialContracts: {
  kind: string;
  title: string;
  jotformFormId: string;
  body: string;
  commitment?: string;
  needsYear: boolean;
  needsPosition: boolean;
  needsRepresentative: boolean;
  needsAcknowledgment: boolean;
}[] = [
  {
    kind: "ASSOCIATE_CONTRACT",
    title: "Associates Contract",
    jotformFormId: "261167512178054",
    body: `GLOBAL BAPTIST TRAINING FOUNDATION

ASSOCIATE AGREEMENT

This Associate Agreement (“Agreement”) is entered into by and between Global Baptist Training Foundation (hereinafter referred to as “GBTF”) and the undersigned Associate (hereinafter referred to as “Associate”).

1. Statement of Faith
The Associate affirms full agreement with the official Statement of Faith of GBTF and agrees to uphold and promote these beliefs in all ministry-related activities. (see attached Statement of Faith)

2. Use of Approved Materials
The Associate agrees to use only GBTF-approved materials in all teaching, training, and ministry functions conducted under the name or authority of GBTF.

3. Ministry Property
The Associate acknowledges that any vehicles, equipment, materials, or other property provided by GBTF remain the sole property of GBTF. The Associate agrees to return all such property in good condition, reasonable wear and tear excepted, immediately upon request or upon termination/separation from GBTF.

EXCEPTIONS: The one exception to this policy applies to buildings constructed by GBTF in partnership with its ministry partners and donors. Such buildings, along with their contents, shall remain the property of the local church for which they were built. GBTF affirms and upholds the autonomy and authority of the local churches it plants and serves.

4. Reporting and Documentation
The Associate agrees to submit all required reports, records, and documentation accurately and in a timely manner as directed by GBTF leadership.

5. Standards of Integrity
The Associate agrees to maintain the highest standards of spiritual, moral, and financial integrity. Any breach of integrity in these areas may result in immediate review and possible termination of this Agreement.

6. Financial Stewardship
The Associate agrees to exercise careful, honest, and transparent handling of all funds entrusted to them in connection with GBTF ministry activities and to comply with all financial policies established by GBTF.

7. Termination
GBTF reserves the right to terminate this Agreement at any time if the Associate fails to comply with the terms outlined herein or engages in conduct deemed inconsistent with the mission, values, or standards of GBTF.

8. Acknowledgment
By signing below, the Associate acknowledges that they have read, understood, and agree to abide by the terms and conditions of this Agreement.`,
    needsYear: false,
    needsPosition: true,
    needsRepresentative: false,
    needsAcknowledgment: true,
  },
  {
    kind: "ASSOCIATE_AGREEMENT",
    title: "GBTF Associate Agreement",
    jotformFormId: "263475946559072",
    body: `GLOBAL BAPTIST TRAINING FOUNDATION

ASSOCIATE AGREEMENT

This Associate Agreement (“Agreement”) is entered into by and between Global Baptist Training Foundation (hereinafter referred to as “GBTF”) and the undersigned Associate (hereinafter referred to as “Associate”).

1. Statement of Faith
The Associate affirms full agreement with the official Statement of Faith of GBTF and agrees to uphold and promote these beliefs in all ministry-related activities. (see attached Statement of Faith)

2. Use of Approved Materials
The Associate agrees to use only GBTF-approved materials in all teaching, training, and ministry functions conducted under the name or authority of GBTF.

3. Ministry Property
The Associate acknowledges that any vehicles, equipment, materials, or other property provided by GBTF remain the sole property of GBTF. The Associate agrees to return all such property in good condition, reasonable wear and tear excepted, immediately upon request or upon termination/separation from GBTF.

EXCEPTIONS: The one exception to this policy applies to buildings constructed by GBTF in partnership with its ministry partners and donors. Such buildings, along with their contents, shall remain the property of the local church for which they were built. GBTF affirms and upholds the autonomy and authority of the local churches it plants and serves.

4. Reporting and Documentation
The Associate agrees to submit all required reports, records, and documentation accurately and in a timely manner as directed by GBTF leadership.

5. Standards of Integrity
The Associate agrees to maintain the highest standards of spiritual, moral, and financial integrity. Any breach of integrity in these areas may result in immediate review and possible termination of this Agreement.

6. Financial Stewardship
The Associate agrees to exercise careful, honest, and transparent handling of all funds entrusted to them in connection with GBTF ministry activities and to comply with all financial policies established by GBTF.

7. Termination
GBTF reserves the right to terminate this Agreement at any time if the Associate fails to comply with the terms outlined herein or engages in conduct deemed inconsistent with the mission, values, or standards of GBTF.

8. Acknowledgment
By signing below, the Associate acknowledges that they have read, understood, and agree to abide by the terms and conditions of this Agreement.`,
    needsYear: false,
    needsPosition: true,
    needsRepresentative: true,
    needsAcknowledgment: false,
  },
  {
    kind: "AFRICA_CHARITABLE_FUNDS_ADMINISTRATOR",
    title: "Africa Charitable Funds Administrator",
    jotformFormId: "263475397243062",
    body: `Global Baptist Training Foundation
Africa Charitable Funds Administrator

I will commit each week to:
Receive and dispense funds to approved GBTF staff persons, church planters, and any other designated persons approved by the GBTF board of advisors either in the USA or Africa.
Manage and track data and prospects
Once established as a registered charity in the country of Rwanda, the Africa Charitable Funds Administrator (hereafter called the ACFA), will build a liaison with all potential Rwandan/African donors for the support of GBTF Rwanda. A contact list of names, email addresses, mailing addresses, etc will be maintained and used to solicit gifts to GBTF for the purpose of carrying out the mission of training nationals in Rwanda and Africa.
Develop and maintain reports for all donations and monthly payouts for those carrying out GBTF initiatives.
Undertake prospect research.
Interact professionally with donors, including at events.
Maintain organized and up-to-date paper and electronic files.
Manage charitable country registrations process.`,
    needsYear: true,
    needsPosition: false,
    needsRepresentative: false,
    needsAcknowledgment: false,
  },
  {
    kind: "REGIONAL_COORDINATOR_YEARLY",
    title: "Regional Coordinator Yearly Contract",
    jotformFormId: "263476130749059",
    body: `Global Baptist Training Foundation
Yearly Contract for Regional Coordinators

To maintain regular contact and a friendly working relationship with each of the National Coordinators in my region.
To make sure every National Coordinator is in regular contact with every GBTF trained pastor who has or is currently planting a church.
To oversee and encourage church planting among our trained men in all of our GBTF classrooms, meetings, and planned gatherings.

(Note: those who aspire to start a church plant must have no less than 8 courses of the GBTF curriculum completed and have the full approval of their own local church.)
To oversee that the National Coordinators are submitting the salvations and baptisms of all GBTF church plants in every region of their country regularly on the GBTF APP for quarterly reporting.
To know and maintain the total number (regarding church plants from the beginning of GBTF) of GBTF classes, existing GBTF church plants, and any new church plants in current calendar year.
To support my leadership in prayer and clearly communicate issues without a critical spirit.`,
    commitment: "I {firstName} {lastName} commit to fulfilling the following responsibilities as a GBTF Regional Coordinator:",
    needsYear: true,
    needsPosition: false,
    needsRepresentative: false,
    needsAcknowledgment: false,
  },
  {
    kind: "CHURCH_PLANTER_YEARLY",
    title: "Church Planter Yearly Contract",
    jotformFormId: "263475531574059",
    body: `GBTF Church Planter's Yearly Contract

Maintain regular contact with my National Coordinator at least once every month to submit prayer requests, congregational needs, etc.
Provide quarterly data of God's blessings of salvations and baptisms.
Give one testimony with your picture how GBTF has enabled your ministry to flourish under God's leadership. (These will be posted on Social Media so public can see you)
Provide pictures of your church work and church members. (For Social Media use)
Maintain my GBTF bank Eco bank account. (See National Coordinator if you have questions)`,
    commitment: "I {firstName} {lastName} commit this year as a GBTF trained church planter to:",
    needsYear: true,
    needsPosition: false,
    needsRepresentative: false,
    needsAcknowledgment: false,
  },
  {
    kind: "IT_DIRECTOR_YEARLY",
    title: "IT Director/Assistants Yearly Contract",
    jotformFormId: "263475867794075",
    body: `Global Baptist Training Foundation
Yearly Contract for IT Director/Assistants

1. To continuously upgrade and maintain the GBTF App for use among the GBTF constituency.

2. To insure that all official sign-able leadership documents are available to all appropriate GBTF personnel.

3. To oversee training for phone usage,

(Note: those who aspire to start a church plant must have no less than 8 courses of the GBTF curriculum completed and have the full approval of their own local church.)

4. To oversee that the national coordinators are submitting the salvations and baptisms of all GBTF church plants in every region of their country regularly on the GBTF APP for quarterly reporting.`,
    commitment: "I {firstName} {lastName} commit to fulfilling the following responsibilities as a GBTF IT Director/Assistants:",
    needsYear: true,
    needsPosition: false,
    needsRepresentative: false,
    needsAcknowledgment: false,
  },
  {
    kind: "NATIONAL_COORDINATOR_YEARLY",
    title: "National Coordinator Yearly Contract",
    jotformFormId: "263476045802054",
    body: `Global Baptist Training Foundation
Yearly Contract for National Coordinators

To maintain regular contact and a friendly working relationship with each of the GBTF church planters in my country.
To make sure I know and communicate with every GBTF trained pastor who has or is currently pastoring a church or with those who are desiring to plant a church.
To oversee and encourage church planting among our trainers and church planters in my country in all our GBTF classrooms, meetings, and planned gatherings.(Note: those who aspire to start a church plant must have no less than 8 courses of the GBTF curriculum completed and have the full approval of their own local church.)

To oversee that the church planters are submitting the salvations and baptisms of all GBTF church plants in every region of the country regularly on the GBTF APP for quarterly reporting.
To know and maintain the total number (regarding church plants from the beginning of GBTF) of GBTF classes, existing GBTF church plants, and any new church plants.
To support my leadership in prayer and clearly communicate issues without a critical spirit.`,
    commitment: "I {firstName} {lastName} commit to fulfilling the following responsibilities as a GBTF National Coordinators",
    needsYear: true,
    needsPosition: false,
    needsRepresentative: false,
    needsAcknowledgment: false,
  },
  {
    kind: "AFRICAN_DIRECTOR_YEARLY",
    title: "African GBTF Director Yearly Contract",
    jotformFormId: "263476121364052",
    body: `Global Baptist Training Foundation
Yearly Contract for African GBTF Director

To maintain a strong doctrinal commitment to the Scriptures among those being trained to train others.
To set a Godly example of leadership and professionalism that demonstrates what it looks like to humbly follow Christ under any and all changing circumstances.
To open at least six new countries each year until 2032 when all 54 African countries are opened to GBTF classes and training and then continuing to train nationals in all 54 countries to start churches and reach their own nations with the gospel.
To maintain regular contact and a friendly working relationship with each of the Regional Coordinators and other GBTF leaders on the continent by regularly inspecting what you expect them to do.
To oversee that all Regional Directors and National Coordinators are submitting the salvations and baptisms of all GBTF church plants in every region of each country regularly on the GBTF APP for quarterly reporting.
To know and maintain (in conjunction with the IT Director) the total number of all existing GBTF Church Plants, current church plants in this calendar year, and all classes held this calendar year.
To directly oversee the Directors of GBTF Evangelism/Church Planting and IT departments by regularly inspecting what you are expecting to do.`,
    commitment: "I {firstName} {lastName} commit to fulfilling the following responsibilities as a GBTF African Director.",
    needsYear: true,
    needsPosition: false,
    needsRepresentative: false,
    needsAcknowledgment: false,
  },
];
