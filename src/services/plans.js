const GEMINI_MODEL = "gemini-3-flash-preview";
const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const PLAN_COLORS = {
  conservador: "green",
  balanceado: "yellow",
  agresivo: "red",
};

function normalizeLevel(value) {
  const map = {
    bajo: 1,
    medio: 2,
    alto: 3,
  };

  return map[value] ?? 2;
}

function resolveRainBand(recentRainMm) {
  if (!Number.isFinite(recentRainMm)) return "media";
  if (recentRainMm >= 15) return "alta";
  if (recentRainMm >= 6) return "media";
  return "baja";
}

function clampRiskLevel(value) {
  if (value <= 1) return "bajo";
  if (value >= 3) return "alto";
  return "medio";
}

export function computeCropPlanningMetrics(cropProfiles, hectares, climate, userInputs) {
  const rainBand = resolveRainBand(climate?.recentRainMm);
  const soilLevel = normalizeLevel(userInputs.soilQuality);
  const userRiskLevel = normalizeLevel(userInputs.riskTolerance);
  const hasIrrigation = Boolean(userInputs.hasIrrigation);
  const temperature = climate?.temperature ?? climate?.currentTemperature ?? 22;
  const humidity = climate?.humidity ?? climate?.currentHumidity ?? 55;
  const recentRainMm = climate?.recentRainMm ?? climate?.currentRain ?? 0;

  return Object.entries(cropProfiles).map(([cropKey, profile]) => {
    const costPerHectare = profile.seedCostPerHa + profile.operatingCostPerHa;
    const costTotal = costPerHectare * hectares;
    const productionTotal = profile.expectedYieldTnHa * hectares;
    const incomeTotal = productionTotal * profile.cropPricePerTon;
    const profitability = incomeTotal - costTotal;
    const profitabilityPercent = costTotal > 0 ? (profitability / costTotal) * 100 : 0;

    let riskScore = 2;

    if (cropKey === "corn" && (!hasIrrigation || recentRainMm < 8)) riskScore += 1;
    if (cropKey === "wheat" && temperature > 28) riskScore += 1;
    if (cropKey === "sunflower" && soilLevel <= 1) riskScore += 1;
    if (cropKey === "soy" && humidity >= 50 && recentRainMm >= 6) riskScore -= 0.5;
    if (soilLevel >= 3 && cropKey === "corn") riskScore -= 0.5;
    if (soilLevel <= 1 && cropKey === "corn") riskScore += 0.5;
    if (rainBand === "baja" && !hasIrrigation) riskScore += 0.5;
    if (userRiskLevel === 1 && profitabilityPercent < 35) riskScore += 0.25;

    return {
      cropKey,
      name: profile.label,
      hectares,
      costPerHectare,
      costTotal,
      productionTotal,
      incomeTotal,
      profitability,
      profitabilityPercent,
      risk: clampRiskLevel(riskScore),
      climateContext: {
        rainBand,
        temperature,
        humidity,
        recentRainMm,
      },
    };
  });
}

export function buildPlanningPayload(field, climate, userInputs, metrics) {
  return {
    ubicacion: field?.name ?? "Campo sin nombre",
    hectareas: Number((field?.hectares ?? 0).toFixed(2)),
    clima: {
      temperaturaPromedio: climate?.temperature ?? null,
      temperaturaActual: climate?.currentTemperature ?? null,
      humedad: climate?.humidity ?? null,
      humedadActual: climate?.currentHumidity ?? null,
      lluviaMmReciente: climate?.recentRainMm ?? 0,
      lluviaMmActual: climate?.currentRain ?? 0,
      sensacionTermica: climate?.feelsLike ?? null,
      vientoPromedio: climate?.windSpeed ?? null,
      presionPromedio: climate?.pressure ?? null,
      nubosidadPromedio: climate?.cloudiness ?? null,
    },
    suelo: userInputs.soilQuality,
    riesgoUsuario: userInputs.riskTolerance,
    riego: userInputs.hasIrrigation,
    comentariosUsuario: userInputs.comments,
    cultivos: metrics.map((metric) => ({
      nombre: metric.name,
      clave: metric.cropKey,
      costoTotal: Number(metric.costTotal.toFixed(2)),
      ingresoTotal: Number(metric.incomeTotal.toFixed(2)),
      rentabilidad: Number(metric.profitability.toFixed(2)),
      rentabilidadPorcentaje: Number(metric.profitabilityPercent.toFixed(2)),
      riesgo: metric.risk,
    })),
  };
}

function planNameToTone(name) {
  const lowered = name.toLowerCase();
  if (lowered.includes("conserv")) return "conservador";
  if (lowered.includes("agres")) return "agresivo";
  return "balanceado";
}

function pickMetricForTone(metrics, tone) {
  const sortedByProfit = [...metrics].sort((a, b) => b.profitability - a.profitability);
  const sortedByLowRisk = [...metrics].sort((a, b) => normalizeLevel(a.risk) - normalizeLevel(b.risk) || b.profitability - a.profitability);

  if (tone === "conservador") {
    return sortedByLowRisk[0] ?? metrics[0];
  }

  if (tone === "agresivo") {
    return sortedByProfit[0] ?? metrics[0];
  }

  return sortedByProfit.find((metric) => metric.risk !== "alto") ?? sortedByProfit[0] ?? metrics[0];
}

export function buildFallbackPlans(metrics, userInputs) {
  const basePlans = [
    {
      nombre: "Plan conservador",
      tone: "conservador",
      justificacion: "Prioriza estabilidad operativa y menor exposicion a eventos climaticos.",
      ventajas: "Menor volatilidad y costos mas predecibles.",
      riesgos: "Puede resignar parte del margen potencial.",
    },
    {
      nombre: "Plan balanceado",
      tone: "balanceado",
      justificacion: "Busca equilibrio entre rentabilidad esperada y nivel de riesgo.",
      ventajas: "Combina buen margen con un perfil de riesgo moderado.",
      riesgos: "Sigue sensible a cambios climaticos o de mercado.",
    },
    {
      nombre: "Plan agresivo",
      tone: "agresivo",
      justificacion: "Apunta al mayor retorno esperado aceptando mayor exposicion.",
      ventajas: "Maximiza el potencial economico del lote.",
      riesgos: "Mayor dependencia de clima, suelo y mercado.",
    },
  ];

  return basePlans.map((plan) => {
    const metric = pickMetricForTone(metrics, plan.tone);
    return enrichPlanWithMetric({
      nombre: plan.nombre,
      cultivo: metric?.name ?? "Sin dato",
      justificacion: `${plan.justificacion} Suelo ${userInputs.soilQuality}, riego ${userInputs.hasIrrigation ? "disponible" : "limitado"} y tolerancia ${userInputs.riskTolerance}.`,
      ventajas: plan.ventajas,
      riesgos: plan.riesgos,
    }, metrics);
  });
}

function extractTextFromGeminiResponse(payload) {
  return payload?.candidates?.[0]?.content?.parts?.map((part) => part?.text ?? "").join("") ?? "";
}

function parseJsonResponse(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new Error("La respuesta de Gemini no vino en JSON valido.");
    }
    return JSON.parse(match[0]);
  }
}

export async function generateGeminiPlans(geminiApiKey, payload) {
  const systemInstruction = "Sos un experto en agronomia y planificacion agricola. Debes generar planes realistas usando solo los datos provistos y responder exclusivamente en JSON valido.";
  const userPrompt = [
    "A partir de los siguientes datos, genera 3 planes de cultivo:",
    "1. Plan conservador (bajo riesgo)",
    "2. Plan balanceado",
    "3. Plan agresivo (mayor rentabilidad)",
    "Para cada plan incluir: nombre, cultivo, justificacion, ventajas y riesgos.",
    "No calcules numeros nuevos ni inventes valores. Usa unicamente la informacion recibida.",
    "Responde estrictamente como JSON con esta forma: {\"planes\":[{\"nombre\":\"...\",\"cultivo\":\"...\",\"justificacion\":\"...\",\"ventajas\":\"...\",\"riesgos\":\"...\"}]}",
    `Datos: ${JSON.stringify(payload)}`,
  ].join("\n");

  const response = await fetch(GEMINI_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": geminiApiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Error Gemini (${response.status}).`);
  }

  const payloadResponse = await response.json();
  const text = extractTextFromGeminiResponse(payloadResponse);
  const parsed = parseJsonResponse(text);

  if (!Array.isArray(parsed?.planes)) {
    throw new Error("Gemini no devolvio una lista de planes valida.");
  }

  return parsed.planes;
}

export function enrichPlanWithMetric(plan, metrics) {
  const metric = metrics.find((item) => item.name.toLowerCase() === String(plan.cultivo).toLowerCase() || item.cropKey === plan.cultivo);
  const tone = plan.tone ?? planNameToTone(plan.nombre);

  return {
    ...plan,
    tone,
    color: PLAN_COLORS[tone] ?? "yellow",
    metric,
  };
}
