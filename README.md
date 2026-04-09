# Grocery Automation — Setup Guide

This guide walks you through setting up the grocery automation from scratch. No coding experience required — just follow the steps in order.

## Overview

Three Apple Shortcuts work together with a Google Sheet and Claude to handle your weekly meal planning:

- **Meal Prep** — pick 5–7 recipes (sorted by fewest missing ingredients), add the grocery list to a native Reminders list, and save the week's selections. Any leftover recipes from last week are cleared automatically.
- **Cook Today** — see only this week's remaining recipes, pick one, get the steps as a text message, mark it as cooked, and have the pantry updated automatically
- **Done Shopping** — reads completed items from your Groceries Reminders list and syncs them to your Pantry tab automatically

---

## 1. Google Sheet Setup

Start by making a copy of the template Sheet linked in the article. Your Sheet needs two tabs set up exactly as described below.

### Recipes Tab

This is where you keep all your recipes. It has four columns:

| Recipe Name | Ingredients | Steps | This Week |
|---|---|---|---|
| Pasta Carbonara | 200g spaghetti, 3 eggs, 100g pancetta, 50g parmesan, black pepper | 1. Boil salted water and cook spaghetti al dente | ☐ |
| Chicken Tikka Masala | 2 chicken breasts, 1 cup yogurt, 1 tbsp garam masala, 1 can tomatoes, heavy cream | 1. Marinate chicken in yogurt and spices for 30 min | ☐ |

**Column C — Steps:** Write each step on its own line inside the cell. To add a line break within a cell, use **Alt+Enter** (Mac) or **Ctrl+Enter** (Windows) — don't press regular Enter, which moves to the next row.

**Column D — This Week:** Uses native Google Sheets checkboxes. To add them: select all the cells in column D (below the header), then go to **Insert > Checkbox**. Leave them all unchecked to start — the Shortcuts manage these automatically.

**Tip:** The Ingredients column is a free-text, comma-separated list. Write it however feels natural — quantities, units, whatever you'd actually say. Claude is flexible.

### Pantry Tab

This is where you track what you already have at home. It has three columns. Column B uses native Google Sheets checkboxes (not typed text). Column C is optional free-text for quantities.

| Item        | Have It | Quantity  |
|-------------|---------|-----------|
| tomatoes    | ☑       | 5         |
| olive oil   | ☑       |           |
| garlic      | ☑       | 8 cloves  |
| soy sauce   | ☐       |           |

To add checkboxes: click a cell in Column B, then go to **Insert > Checkbox**.

**Column C — Quantity:** Optional. Enter a number or number + unit (e.g. `5`, `8 cloves`, `2 cups`). Leave blank if you don't track exact amounts — the item will just be unchecked when you cook with it.

When Cook Today is run, quantities are deducted automatically. Items that hit zero are unchecked and their quantity is cleared.

**Tip:** After each grocery run, check the items you bought. Cook Today will automatically uncheck items as you cook with them — you only need to manually uncheck something if you used it outside of a recipe.

---

## 2. Apps Script Setup

The Apps Script is the engine that connects your Sheet to Claude and sends data back to your Shortcuts.

1. In your Google Sheet, click **Extensions > Apps Script**
2. Delete everything currently in the editor
3. Paste the full contents of `grocery-automation.gs` (from this folder)
4. Click **Save** (the floppy disk icon, or Cmd/Ctrl + S)

---

## 3. API Key Setup (Script Properties)

Your API key needs to be stored securely in Apps Script — never paste it directly into the code.

1. In the Apps Script editor, click the **gear icon** on the left sidebar (Project Settings)
2. Scroll down to the **Script Properties** section
3. Click **Add script property**
4. Set the name to `ANTHROPIC_API_KEY`
5. Set the value to your Anthropic API key
6. Click **Save script properties**

**Note:** You can get a free API key at [console.anthropic.com](https://console.anthropic.com). You'll need to create an account if you don't have one.

---

## 4. Deploy as Web App

This step makes your script accessible to your iPhone Shortcuts over the internet.

1. In the Apps Script editor, click **Deploy** > **New deployment**
2. Click the **gear icon** next to the "Type" label and select **Web app**
3. Set **Execute as** to: `Me`
4. Set **Who has access** to: `Anyone`
5. Click **Deploy**
6. When prompted, click through to **authorize** the script — it needs permission to read your Google Sheet
7. Copy the **Web App URL** that appears at the end — you'll need this in the next two steps

---

## 5. Apple Shortcut Setup

### Shortcut 1 — Meal Prep

1. Tap the Meal Prep Shortcut link in the article to import it
2. When prompted, paste your **Web App URL**
3. Run the Shortcut — it will call your Web App, show a multi-select picker sorted by fewest missing ingredients, and let you pick 5–7 recipes
4. After you confirm, it sends a POST with your selections — the script saves them as this week's recipes and returns your grocery list
5. The Shortcut loops through the returned `items` array and uses the **Add Reminder** action to add each item to a list named **Groceries**
6. A notification confirms: "X items added to your Groceries list"

### Shortcut 2 — Cook Today

1. Tap the Cook Today Shortcut link in the article to import it
2. When prompted, paste your **Web App URL**
3. Run the Shortcut — it calls your Web App with `?mode=thisweek` to fetch only this week's remaining recipes, then shows a single-select picker
4. After you pick a recipe, it sends a POST with `{"action": "get_steps", "recipe": "..."}` — the script returns the steps, unchecks that recipe in the sheet, and deducts the recipe's ingredients from your Pantry tab — items with a tracked quantity are reduced, items without a quantity are unchecked
5. The Shortcut sends the steps to your own number via **iMessage**

### Shortcut 3 — Done Shopping

1. Tap the Done Shopping Shortcut link in the article to import it
2. When prompted, paste your **Web App URL**
3. Run this Shortcut after you've finished shopping and checked off items in Reminders
4. It uses **Find Reminders** — filtered to list **Groceries**, completed is **true** — and collects the titles
5. If no completed items are found, it shows an alert: "No completed items found"
6. It POSTs `{"action": "update_pantry", "items": [...titles...]}` to your Web App URL
7. Existing Pantry items get checked TRUE; new items are appended as new rows
8. Completed reminders are removed from the Groceries list
9. A notification confirms: "Pantry updated!"

---

## Usage

- **Start of week:** Open the Meal Prep Shortcut, pick your recipes for the week, and the items are added directly to your **Groceries** Reminders list
- **At the store:** Open the Reminders app and check off items as you add them to your cart — works offline
- **After shopping:** Run the **Done Shopping** Shortcut — it reads your checked-off items and syncs them to the Pantry tab automatically. New items you've never tracked before are added to the Pantry automatically
- **Day of cooking:** Open the Cook Today Shortcut, pick what you're making, and the steps are sent straight to your phone
- **After cooking:** Your Pantry updates automatically — quantities are reduced and items you've run out of are unchecked
- **Adding recipes:** Add new rows to the Recipes tab anytime — all Shortcuts will include them automatically

---

## Troubleshooting

- **"Error" alert on first run:** Check that the Web App URL is pasted correctly in the Shortcut. There shouldn't be any extra spaces or line breaks
- **No recipes showing in the picker:** Make sure your Recipes tab has data and that the Apps Script has been deployed (Step 4)
- **Cook Today shows no recipes:** The "This Week" column (D) has no checkboxes ticked. Run Meal Prep first to select this week's recipes
- **Steps are showing as one long line:** Make sure you used Alt+Enter (Mac) / Ctrl+Enter (Windows) to add line breaks in the Steps cell — not a comma or slash
- **Items you already have are showing up in your list:** Make sure the Pantry checkboxes are actually checked. They must be native Google Sheets checkboxes — not the word "yes" or a checkmark character typed manually
- **API errors:** Double-check that `ANTHROPIC_API_KEY` is set correctly in Script Properties (Step 3) and that your key is active at console.anthropic.com
- **"No completed items found" when running Done Shopping:** Make sure you've checked off items in the **Groceries** Reminders list (not a different list) before running the Shortcut
- **Pantry tab not updating:** Redeploy the Apps Script as a new version (Deploy → Manage deployments → New version) after pasting the updated code
