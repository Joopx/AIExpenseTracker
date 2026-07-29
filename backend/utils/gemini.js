import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

if (!process.env.GEMINI_API_KEY) {
  console.error(
    "⚠️ WARNING: GEMINI_API_KEY is not set. AI features will not work.",
  );
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Default Model Name
const MODEL_NAME = "gemini-2.5-flash";

/**
 * 1. Generate Monthly Insight
 */
export const generateMonthlyInsight = async ({
  totalIncome,
  totalExpense,
  savingsRate,
  expenseBreakdown = [],
  previousMonths = [],
  currency = "USD",
}) => {
  const breakdownText =
    expenseBreakdown.length > 0
      ? expenseBreakdown
          .map((c) => `-${c.category}: ${currency} ${c.amount.toFixed(2)}`)
          .join("\n")
      : "- No expenses recorded yet";

  const trendText =
    previousMonths.length > 0
      ? previousMonths
          .map(
            (m) =>
              `-${m.month}: Income ${currency} ${m.income.toFixed(2)}, Expenses ${currency} ${m.expenses.toFixed(2)}`,
          )
          .join("\n")
      : "- No previous month data available";

  const prompt = `Analyze this user's monthly financial data and generate actionable insights.
Currency: ${currency}
Total Income (this month): ${currency} ${totalIncome.toFixed(2)}
Total Expense (this month): ${currency} ${totalExpense.toFixed(2)}
Savings Rate: ${savingsRate.toFixed(1)}%

Expense breakdown by category (this month):
${breakdownText}

Previous months trend:
${trendText}

Constraints:
- "healthScore" must be an integer between 0 and 100.
- Provide 3 actionable recommendations.
- Reference actual numbers from the data.
- Tone should be friendly but honest.`;

  try {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
            concerns: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                },
                required: ["title", "detail"],
              },
            },
            topSpendingCategory: { type: Type.STRING, nullable: true },
            estimatedMonthlySavings: { type: Type.NUMBER },
            healthScore: { type: Type.INTEGER },
          },
          required: [
            "summary",
            "highlights",
            "concerns",
            "recommendations",
            "topSpendingCategory",
            "estimatedMonthlySavings",
            "healthScore",
          ],
        },
      },
    });

    return JSON.parse(response.text);
  } catch (error) {
    console.error("Gemini API error (monthly insight):", error);
    throw new Error("Failed to generate monthly insight. Please try again.");
  }
};

/**
 * 2. Generate Budget Alert
 */
export const generateBudgetAlert = async ({
  categoryName,
  budgetAmount,
  spentAmount,
  daysIntoPeriod,
  totalPeriodDays,
  currency = "USD",
}) => {
  const percentUsed = ((spentAmount / budgetAmount) * 100).toFixed(1);
  const daysLeft = totalPeriodDays - daysIntoPeriod;

  const prompt = `A user is tracking a budget. Generate a helpful alert.

Category: ${categoryName}
Budget: ${currency} ${budgetAmount.toFixed(2)}
Spent so far: ${currency} ${spentAmount.toFixed(2)} (${percentUsed}% used)
Days into period: ${daysIntoPeriod} of ${totalPeriodDays} (${daysLeft} days remaining)

Severity guide:
- info: under 70% spent
- warning: 70-100% spent
- critical: over 100% spent`;

  try {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            severity: {
              type: Type.STRING,
              enum: ["info", "warning", "critical"],
            },
            title: { type: Type.STRING },
            message: { type: Type.STRING },
            suggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["severity", "title", "message", "suggestions"],
        },
      },
    });

    return JSON.parse(response.text);
  } catch (error) {
    console.error("Gemini API error (budget alert):", error);
    throw new Error("Failed to generate budget alert.");
  }
};

/**
 * 3. Generate Savings Tips
 */
export const generateSavingsTips = async ({
  topCategories = [],
  monthlyIncome,
  currency = "USD",
}) => {
  const categoryText =
    topCategories.length > 0
      ? topCategories
          .map(
            (c) =>
              `- ${c.category}: ${currency} ${c.amount.toFixed(2)} across ${c.transactionCount || 0} transactions`,
          )
          .join("\n")
      : "- No spending data available";

  const prompt = `Generate personalized savings tips for a user.

Monthly Income (last 30 days): ${currency} ${monthlyIncome.toFixed(2)}
Top spending categories (last 30 days):
${categoryText}

Provide exactly 4 tips. Each tip should reference an actual category from the data and include a realistic monthly savings estimation.`;

  try {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overallTip: { type: Type.STRING },
            tips: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING },
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                  estimatedSavings: { type: Type.NUMBER },
                },
                required: ["category", "title", "detail", "estimatedSavings"],
              },
            },
          },
          required: ["overallTip", "tips"],
        },
      },
    });

    return JSON.parse(response.text);
  } catch (error) {
    console.error("Gemini API error (savings tips):", error);
    throw new Error("Failed to generate savings tips.");
  }
};

/**
 * 4. Analyze Transaction List
 * Scans a array of recent transactions to identify patterns, recurring subscriptions,
 * unusual spikes, and quick wins for saving money.
 */
export const analyzeTransactionList = async ({
  transactions,
  currency = "USD",
}) => {
  const formData = (d) => {
    if (!d) return "";
    if (d instanceof Date) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }
    return String(d).split("T")[0];
  };
  const lines = transactions
    .slice(0, 50)
    .map((t) => {
      const date = formatDate(t.transaction_date);
      const amt = parseFloat(t.amount).toFixed(2);
      const cat = t.category_name || "uncategorized";
      const desc = t.description ? `| ${t.description}` : "";
      return `- ${date}: ${t.type} ${currency} ${amt} | ${cat}${desc}`;
    })
    .join("\n");

  const prompt = `Analyze these ${transactions.length} transactions and provide a concise, helpful spending insight. Focus on patterns, notable observations
            Transactions:
            ${lines}
            
            Return ONLY valid JSON (no markdown):
            {
                "insight": "2-4 sentence analysis with specific numbers from the data. Tone: friendly,helpful.",
                "highlight": "Single short phrase capturing the key takeway (e.g., 'Heavy on dining', 'Stable income','Dining spike' )"
            }`;
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });
    const cleaned = stripMarkdown(response.text);
    return JSON.parse(cleaned);
  } catch (error) {
    console.error("Gemini API error (transaction analysis):", error);
    throw new Error("Failed to analyze transaction list.");
  }
};


export const analyzeBudgetList = async({budgets,currency = 'USD'}) =>{
    const lines = budgets.map((b) =>{
        const spent = parseFloat(b.spent);
        const total = parseFloat (b.amount);
        const pct = total > 0 ? ((spent/total) * 100).toFixed(1) : '0';
        return `Budget ID  ${b.id} | Category: ${b.category_name} | Limit: ${currency} ${total.toFixed(2)} | SpendCurrency`
    }).join('\n');

    const prompt = `You're a personal finance assistant. Analyze each budget below and provide a one-sentence verdict 

    Today: ${new Date().toISOString().split('T')[0]}

    Budgets:
    ${lines} 

    For each budget, return:
    -status: 'good' (well-paced, under target), 'caution' (approaching limit or above 70%), or 'concerning' (over 80%)
    -message: A specific, friendly 1-sentence assessment with actionable feedback or encouragement

    Return ONLY valid JSON (no markdown):
    {
    "analyses": [
    { "budgetId": number, "status": "good"|"caution"|"concerning","message":"string"
    }]
    
}`;

 try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });
    const cleaned = stripMarkdown(response.text);
    return JSON.parse(cleaned);
  } catch (error) {
    console.error("Gemini API error (analyze budgets):", error);
    throw new Error("Failed to analyze budgets.");
  }
};
    
  
export default{
    generateMonthlyInsight,
    generateBudgetAlert,
    generateSavingsTips,
    analyzeTransactionList,
    analyzeBudgetList,
};