# JANKOFamily card shop

A one-page shop that reads its stock from your Google Sheet.

## Your sheet

| Column | Needed | What goes in it |
|---|---|---|
| PRODUCT NAME | Yes | Card name |
| CATEGORY | Yes | The set. Sets show in the order they first appear. |
| STOCK | Yes | How many you have. 0 or blank hides the card. |
| PRICING | Yes | Price in SGD. Blank hides the card. |
| CARD NUMBER | Add this | For example 4/102. Format the column as **Plain text** first, or Sheets turns 4/10 into a date. |
| IMAGE | Add this | A file name from the `images` folder, a Google Drive share link, or a web link |

- Keep sharing on "Anyone with the link: Viewer".
- Anyone can find the sheet through the website. Keep cost prices and customer details in a different sheet.
- The site does not change the sheet. Lower STOCK yourself when a card sells.

## Put it online

1. Create a public repository on GitHub.
2. Choose Add file, then Upload files. Drag in everything in this folder, including `fonts` and `images`.
3. Go to Settings, then Pages. Under Branch choose `main` and `/ (root)`, then Save.
4. GitHub shows your web address on that page after a minute or two.

## Settings

Edit `config.js` to add your logo, Telegram link or Instagram link, or to use another sheet.
