# Automate Work pilot operations

Serve /pilot.html at the web root. The proposed 30-day pilot costs ₹4,900 before applicable taxes and covers 3 team members, 5 proposal walkthroughs, setup and one review. Confirm the offer before publication. Larger enquiries require a quote. Mail drafts need the customer's Send action. Copy works for customers using webmail.

## Before accepting money

Use one isolated deployment and data store per customer until tenant separation is verified. Test with synthetic records and confirm access restrictions with a second account. Configure the web app and API together, including Firebase access. Create and publish a test proposal. Check the client view excludes costs, gross margin and internal identifiers. Confirm the customer can open the link in a logged-out session.


## Manual invoicing

Reply with scope, exclusions, dates, support limits and full price. Record agreement. Keep the invoice input and output outside the repository and public directory. Use actual seller details, required billing fields and verified tax amounts. The example below is for local testing only.

```json
{"number": "SAMPLE-001", "seller": "Example studio", "client": "Example buyer", "scope": "30-day pilot with setup and review", "issue": "2027-01-01", "due": "2027-01-08", "fee": 4900, "tax": 0, "cost": 2940, "instructions": "Replace with agreed payment details"}
```

```sh
node tools/pilot-invoice.mjs < ../private-input.json > ../private-invoice.html
```

Use the browser print dialog to create a PDF after review. The private cost estimate appears in the terminal only. Include setup labour, usage fees, hosting, support and collection costs. Confirm payment independently before provisioning seats. Track collection date, actual costs and renewal decision separately. Review usage at day 7 and ask for renewal by day 25. Revoke access or renew on the agreed date.
