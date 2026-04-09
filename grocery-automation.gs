// Grocery Automation — Google Apps Script
// Provides a custom menu in Google Sheets + Google Tasks integration.
// Optional: Web App endpoints for Apple Shortcut / Reminders users.

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("🛒 Grocery Helper")
    .addItem("Plan This Week", "showPlanThisWeek")
    .addItem("Cook Tonight", "showCookTonight")
    .addItem("Done Shopping", "doneShopping")
    .addToUi()
}

// ---------------------------------------------------------------------------
// Sidebar launchers
// ---------------------------------------------------------------------------

function showPlanThisWeek() {
  var html = HtmlService.createHtmlOutputFromFile("PlanThisWeek")
    .setTitle("Plan This Week")
    .setWidth(420)
  SpreadsheetApp.getUi().showSidebar(html)
}

function showCookTonight() {
  var html = HtmlService.createHtmlOutputFromFile("CookTonight")
    .setTitle("Cook Tonight")
    .setWidth(420)
  SpreadsheetApp.getUi().showSidebar(html)
}

// ---------------------------------------------------------------------------
// Functions called from sidebars
// ---------------------------------------------------------------------------

function getRecipeSuggestions() {
  var ss = SpreadsheetApp.getActiveSpreadsheet()
  var allRecipes = getAllRecipes(ss)
  var pantryItems = getPantryItems(ss)
  return suggestRecipes(allRecipes, pantryItems)
}

function getThisWeekRecipes() {
  var ss = SpreadsheetApp.getActiveSpreadsheet()
  return getAllRecipes(ss)
    .filter(function (r) {
      return r.thisWeek
    })
    .map(function (r) {
      return r.name
    })
}

function confirmMealPlan(selectedOptions) {
  var ss = SpreadsheetApp.getActiveSpreadsheet()
  var names = selectedOptions.map(function (r) {
    return r.replace(/ \u2014 need \d+ items?$/, "").trim()
  })
  saveThisWeekSelections(names, ss)
  var recipes = getRecipesByName(names, ss)
  var pantryItems = getPantryItems(ss)
  var items = generateGroceryList(recipes, pantryItems)
  if (items.length > 0) pushToGoogleTasks(items)
  return { items: items }
}

function cookRecipe(recipeName) {
  var ss = SpreadsheetApp.getActiveSpreadsheet()
  var matches = getRecipesByName([recipeName], ss)
  if (!matches.length) throw new Error("Recipe not found: " + recipeName)
  clearThisWeekRecipe(recipeName, ss)
  deductFromPantry(matches[0].ingredients, ss)
  return { steps: matches[0].steps }
}

function doneShopping() {
  var completedItems = getCompletedGoogleTasks()
  if (!completedItems.length) {
    SpreadsheetApp.getUi().alert(
      "No completed items found in your Google Tasks Groceries list. Check items off in Google Tasks first.",
    )
    return
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet()
  updatePantry(completedItems, ss)
  clearCompletedGoogleTasks()
  SpreadsheetApp.getUi().alert(
    "✅ Pantry updated with " + completedItems.length + " item(s)!",
  )
}

// ---------------------------------------------------------------------------
// Google Tasks
// ---------------------------------------------------------------------------

function getOrCreateGroceriesTaskList() {
  var lists = Tasks.Tasklists.list()
  var items = lists.items || []
  for (var i = 0; i < items.length; i++) {
    if (items[i].title === "Groceries") return items[i].id
  }
  var newList = Tasks.Tasklists.insert({ title: "Groceries" })
  return newList.id
}

function pushToGoogleTasks(items) {
  var listId = getOrCreateGroceriesTaskList()
  // Clear existing incomplete tasks first to avoid duplicates
  var existing = Tasks.Tasks.list(listId)
  if (existing.items) {
    existing.items.forEach(function (task) {
      if (task.status !== "completed") {
        Tasks.Tasks.remove(listId, task.id)
      }
    })
  }
  items.forEach(function (item) {
    Tasks.Tasks.insert({ title: item }, listId)
  })
}

function getCompletedGoogleTasks() {
  var listId = getOrCreateGroceriesTaskList()
  var result = Tasks.Tasks.list(listId, {
    showCompleted: true,
    showHidden: true,
  })
  return (result.items || [])
    .filter(function (t) {
      return t.status === "completed"
    })
    .map(function (t) {
      return t.title
    })
}

function clearCompletedGoogleTasks() {
  var listId = getOrCreateGroceriesTaskList()
  Tasks.Tasks.clear(listId)
}

// ---------------------------------------------------------------------------
// Web App — for Apple Shortcut / Reminders users (optional)
// ---------------------------------------------------------------------------

function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet()
    if (e.parameter && e.parameter.mode === "thisweek") {
      return jsonResponse({ options: getThisWeekRecipes() })
    }
    if (e.parameter && e.parameter.mode === "getlist") {
      return jsonResponse({ items: getCurrentGroceryTasks() })
    }
    var options = suggestRecipes(getAllRecipes(ss), getPantryItems(ss))
    return jsonResponse({ options: options })
  } catch (error) {
    return errorResponse(error.toString())
  }
}

function getCurrentGroceryTasks() {
  var listId = getOrCreateGroceriesTaskList()
  var result = Tasks.Tasks.list(listId)
  return (result.items || [])
    .filter(function (t) {
      return t.status !== "completed"
    })
    .map(function (t) {
      return t.title
    })
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents)
    var ss = SpreadsheetApp.getActiveSpreadsheet()

    if (body.action === "update_pantry") {
      var parsedItems = (body.items || []).map(parseIngredient)
      updatePantryWithQuantities(parsedItems, ss)
      return jsonResponse({ status: "ok" })
    }

    if (body.action === "get_steps") {
      var recipeName = (body.recipe || "").trim()
      var matches = getRecipesByName([recipeName], ss)
      if (!matches.length)
        return errorResponse("Recipe not found: " + recipeName)
      clearThisWeekRecipe(recipeName, ss)
      deductFromPantry(matches[0].ingredients, ss)
      return jsonResponse({ steps: recipeName + "\n\n" + matches[0].steps })
    }

    // Meal Prep
    var names = (body.recipes || []).map(function (r) {
      return r.replace(/ \u2014 need \d+ items?$/, "").trim()
    })
    saveThisWeekSelections(names, ss)
    var recipes = getRecipesByName(names, ss)
    var items = generateGroceryList(recipes, getPantryItems(ss))
    return jsonResponse({ items: items })
  } catch (error) {
    return errorResponse(error.toString())
  }
}

// ---------------------------------------------------------------------------
// Sheet helpers
// ---------------------------------------------------------------------------

function getAllRecipes(ss) {
  var sheets = ss.getSheets()
  var recipes = []

  for (var s = 0; s < sheets.length; s++) {
    var sheet = sheets[s]
    var name = sheet.getName()

    // Skip the Pantry tab — it's not a recipe sheet
    if (name === "Pantry") continue

    var data = sheet.getDataRange().getValues()

    // Skip sheets with no data rows (only a header, or completely empty)
    if (data.length <= 1) continue

    for (var i = 1; i < data.length; i++) {
      if (!data[i][0]) continue
      recipes.push({
        name: String(data[i][0]).trim(),
        ingredients: String(data[i][1] || "").trim(),
        steps: String(data[i][2] || "").trim(),
        thisWeek: data[i][3] === true,
      })
    }
  }

  return recipes
}

function getRecipesByName(names, ss) {
  var lower = names.map(function (n) {
    return n.trim().toLowerCase()
  })
  return getAllRecipes(ss).filter(function (r) {
    return lower.indexOf(r.name.toLowerCase()) !== -1
  })
}

function getPantryItems(ss) {
  var sheet = ss.getSheetByName("Pantry")
  var data = sheet.getDataRange().getValues()
  var items = []
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] && data[i][1] === true) {
      items.push(String(data[i][0]).trim())
    }
  }
  return items
}

function getPantryWithQuantities(ss) {
  var sheet = ss.getSheetByName("Pantry")
  var data = sheet.getDataRange().getValues()
  var items = []
  for (var i = 1; i < data.length; i++) {
    if (!data[i][0]) continue
    items.push({
      row: i + 1,
      name: String(data[i][0]).trim(),
      checked: data[i][1] === true,
      quantity: String(data[i][2] || "").trim(),
    })
  }
  return items
}

function saveThisWeekSelections(names, ss) {
  var lower = names.map(function (n) {
    return n.trim().toLowerCase()
  })
  var sheets = ss.getSheets()
  for (var s = 0; s < sheets.length; s++) {
    var sheet = sheets[s]
    if (sheet.getName() === "Pantry") continue
    var data = sheet.getDataRange().getValues()
    if (data.length <= 1) continue
    for (var i = 1; i < data.length; i++) {
      if (!data[i][0]) continue
      sheet
        .getRange(i + 1, 4)
        .setValue(lower.indexOf(String(data[i][0]).trim().toLowerCase()) !== -1)
    }
  }
}

function updatePantry(items, ss) {
  var sheet = ss.getSheetByName("Pantry")
  var data = sheet.getDataRange().getValues()
  items.forEach(function (item) {
    var lower = item.trim().toLowerCase()
    var found = false
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim().toLowerCase() === lower) {
        sheet.getRange(i + 1, 2).setValue(true)
        found = true
        break
      }
    }
    if (!found) sheet.appendRow([item.trim(), true])
  })
}

function clearThisWeekRecipe(name, ss) {
  var lower = name.trim().toLowerCase()
  var sheets = ss.getSheets()
  for (var s = 0; s < sheets.length; s++) {
    var sheet = sheets[s]
    if (sheet.getName() === "Pantry") continue
    var data = sheet.getDataRange().getValues()
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim().toLowerCase() === lower) {
        sheet.getRange(i + 1, 4).setValue(false)
        return
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Grocery logic (deterministic — no AI)
// ---------------------------------------------------------------------------

function suggestRecipes(allRecipes, pantryItems) {
  var normalizedPantry = pantryItems.map(function (p) {
    return p.toLowerCase().trim()
  })

  var scored = allRecipes.map(function (recipe) {
    var missing = 0
    recipe.ingredients.split(",").forEach(function (ingredient) {
      ingredient = ingredient.trim().toLowerCase()
      if (!ingredient) return
      var inPantry = normalizedPantry.some(function (p) {
        return (
          ingredient.indexOf(p) !== -1 ||
          p.indexOf(ingredient.replace(/^[\d\s\/\.]+/, "").trim()) !== -1
        )
      })
      if (!inPantry) missing++
    })
    return { name: recipe.name, missing: missing }
  })

  scored.sort(function (a, b) {
    return a.missing - b.missing
  })

  return scored.map(function (r) {
    return (
      r.name +
      " \u2014 need " +
      r.missing +
      " item" +
      (r.missing === 1 ? "" : "s")
    )
  })
}

function generateGroceryList(recipes, pantryItems) {
  var normalizedPantry = pantryItems.map(function (p) {
    return p.toLowerCase().trim()
  })
  var ingredientMap = {} // keyed by normalised ingredient name

  recipes.forEach(function (recipe) {
    recipe.ingredients.split(",").forEach(function (raw) {
      raw = raw.trim()
      if (!raw) return

      var parsed = parseIngredient(raw)
      var nameLower = parsed.name.toLowerCase()

      var inPantry = normalizedPantry.some(function (p) {
        return nameLower.indexOf(p) !== -1 || p.indexOf(nameLower) !== -1
      })

      if (!inPantry) {
        if (!ingredientMap[nameLower]) {
          ingredientMap[nameLower] = {
            name: parsed.name,
            quantity: parsed.quantity,
          }
        } else {
          ingredientMap[nameLower].quantity = combineQuantities(
            ingredientMap[nameLower].quantity,
            parsed.quantity,
          )
        }
      }
    })
  })

  return Object.keys(ingredientMap).map(function (key) {
    var item = ingredientMap[key]
    return item.quantity ? item.quantity + " " + item.name : item.name
  })
}

function combineQuantities(q1, q2) {
  if (!q1 && !q2) return ""
  if (!q1) return q2
  if (!q2) return q1
  var p1 = splitQuantity(q1)
  var p2 = splitQuantity(q2)
  if (p1.unit.toLowerCase() === p2.unit.toLowerCase()) {
    var total = p1.number + p2.number
    var totalStr =
      total % 1 === 0 ? String(total) : String(Math.round(total * 100) / 100)
    return p1.unit ? totalStr + " " + p1.unit : totalStr
  }
  // Different units — show both
  return q1 + " + " + q2
}

function splitQuantity(q) {
  q = q.trim()
  var match = q.match(/^([\d\/\.]+)\s*(.*)$/)
  if (!match) return { number: 0, unit: q }
  var numStr = match[1]
  var num =
    numStr.indexOf("/") !== -1
      ? (function () {
          var p = numStr.split("/")
          return parseFloat(p[0]) / parseFloat(p[1])
        })()
      : parseFloat(numStr)
  return { number: num || 0, unit: match[2].trim() }
}

// ---------------------------------------------------------------------------
// Pantry deduction — deterministic
// ---------------------------------------------------------------------------

function deductFromPantry(ingredients, ss) {
  var pantry = getPantryWithQuantities(ss)
  var sheet = ss.getSheetByName("Pantry")

  ingredients.split(",").forEach(function (raw) {
    raw = raw.trim()
    if (!raw) return

    var parsed = parseIngredient(raw)
    var nameLower = parsed.name.toLowerCase()

    // Find matching pantry item using flexible name matching
    var match = pantry.filter(function (p) {
      var pLower = p.name.toLowerCase()
      return (
        pLower.indexOf(nameLower) !== -1 || nameLower.indexOf(pLower) !== -1
      )
    })[0]

    if (!match || !match.checked) return

    if (!match.quantity) {
      // No quantity tracked — just uncheck
      sheet.getRange(match.row, 2).setValue(false)
    } else {
      // Has quantity — subtract recipe amount
      var remainder = subtractQuantity(match.quantity, parsed.quantity)
      if (!remainder || remainder.number <= 0) {
        // Depleted — uncheck and clear quantity
        sheet.getRange(match.row, 2).setValue(false)
        sheet.getRange(match.row, 3).setValue("")
      } else {
        var remainderStr = remainder.unit
          ? remainder.number + " " + remainder.unit
          : String(remainder.number)
        sheet.getRange(match.row, 3).setValue(remainderStr)
      }
    }
  })
}

function subtractQuantity(pantryQty, recipeQty) {
  if (!recipeQty) return null
  var p = splitQuantity(pantryQty)
  var r = splitQuantity(recipeQty)
  if (p.unit.toLowerCase() === r.unit.toLowerCase() || !p.unit) {
    return { number: p.number - r.number, unit: p.unit }
  }
  // Units don't match — uncheck to be safe
  return { number: 0, unit: p.unit }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseIngredient(item) {
  item = item.trim()
  // Match quantity with unit: "200g spaghetti", "2 cups flour", "3 cloves garlic"
  var withUnit = item.match(
    /^([\d\/\.]+\s*(?:g|kg|ml|l|oz|lb|cups?|tsps?|tbsps?|tablespoons?|teaspoons?|cloves?|cans?|bunch|pinch|handful))\s+(.+)$/i,
  )
  if (withUnit)
    return { quantity: withUnit[1].trim(), name: withUnit[2].trim() }
  // Match bare number: "1 Lemon", "3 Eggs"
  var bareNumber = item.match(/^([\d\/\.]+)\s+(.+)$/)
  if (bareNumber)
    return { quantity: bareNumber[1].trim(), name: bareNumber[2].trim() }
  // No quantity found
  return { quantity: "", name: item }
}

function updatePantryWithQuantities(parsedItems, ss) {
  var sheet = ss.getSheetByName("Pantry")
  var data = sheet.getDataRange().getValues()
  parsedItems.forEach(function (parsed) {
    var lower = parsed.name.toLowerCase()
    var found = false
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim().toLowerCase() === lower) {
        sheet.getRange(i + 1, 2).setValue(true)
        if (parsed.quantity) sheet.getRange(i + 1, 3).setValue(parsed.quantity)
        found = true
        break
      }
    }
    if (!found) {
      sheet.appendRow([parsed.name, true, parsed.quantity || ""])
    }
  })
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  )
}

function errorResponse(message) {
  return ContentService.createTextOutput(
    JSON.stringify({ status: "error", message: message }),
  ).setMimeType(ContentService.MimeType.JSON)
}
