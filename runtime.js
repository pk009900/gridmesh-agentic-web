/**
 * GridMesh Browser-Native Open Agentic Web Runtime (runtime.js)
 * Executes the 3-agent network (Coordinator -> Tariff Negotiator -> Battery Dispatch)
 * in the browser with optional BYO LLM (Mozilla Otari / OpenAI-compatible) or zero-key local mode.
 */

export const INITIAL_GRID_STATE = {
  solarSurplusKw: 48.5,
  gridLoadPct: 62,
  carbonIntensityGPerKwh: 142,
  slots: [
    { id: 'SLOT-11', window: '11:00-12:00', rateUsd: 0.09, solarPct: 94, status: 'OPEN', bookedBy: null },
    { id: 'SLOT-14', window: '14:00-15:00', rateUsd: 0.11, solarPct: 88, status: 'OPEN', bookedBy: null },
    { id: 'SLOT-18', window: '18:00-19:00', rateUsd: 0.34, solarPct: 18, status: 'PEAK_V2G', bookedBy: null },
    { id: 'SLOT-22', window: '22:00-23:00', rateUsd: 0.13, solarPct: 40, status: 'OPEN', bookedBy: null },
  ],
  v2gExports: [],
  totalSavingsUsd: 0,
};

export function createGridState() {
  return JSON.parse(JSON.stringify(INITIAL_GRID_STATE));
}

export class GridMeshRuntime {
  constructor({ manifest, state = createGridState(), llmConfig = null } = {}) {
    this.manifest = manifest;
    this.state = state;
    this.llmConfig = llmConfig; // { endpoint, apiKey, model } optional (Mozilla Otari / OpenAI-compatible)
  }

  getGridState() {
    return {
      solarSurplusKw: this.state.solarSurplusKw,
      gridLoadPct: this.state.gridLoadPct,
      carbonIntensityGPerKwh: this.state.carbonIntensityGPerKwh,
      openSlots: this.state.slots.filter((s) => s.status === 'OPEN'),
      peakSlots: this.state.slots.filter((s) => s.status === 'PEAK_V2G'),
      v2gExportsCount: this.state.v2gExports.length,
      totalSavingsUsd: Number(this.state.totalSavingsUsd.toFixed(2)),
    };
  }

  quoteChargingWindow(kwhNeeded = 25) {
    const open = this.state.slots.filter((s) => s.status === 'OPEN');
    if (!open.length) return { available: false, reason: 'No open charging slots left.' };
    const best = [...open].sort((a, b) => a.rateUsd - b.rateUsd)[0];
    const peakRate = 0.34;
    const costUsd = Number((kwhNeeded * best.rateUsd).toFixed(2));
    const savingsUsd = Number((kwhNeeded * (peakRate - best.rateUsd)).toFixed(2));
    return {
      available: true,
      recommendedSlot: best.id,
      window: best.window,
      kwhNeeded,
      rateUsd: best.rateUsd,
      solarPct: best.solarPct,
      costUsd,
      savingsUsd,
    };
  }

  bookEvSlot(slotId, agentName = 'personal-agent', kwh = 25) {
    const slot = this.state.slots.find((s) => s.id === slotId);
    if (!slot || slot.status !== 'OPEN') {
      return { ok: false, error: `Slot ${slotId} is unavailable.` };
    }
    slot.status = 'BOOKED';
    slot.bookedBy = agentName;
    const savings = Number((kwh * (0.34 - slot.rateUsd)).toFixed(2));
    this.state.totalSavingsUsd = Number((this.state.totalSavingsUsd + savings).toFixed(2));
    this.state.solarSurplusKw = Number(Math.max(0, this.state.solarSurplusKw - kwh * 0.4).toFixed(1));
    return { ok: true, slot, kwh, savingsUsd: savings };
  }

  scheduleV2gExport(kwh = 15, agentName = 'personal-agent') {
    const creditUsd = Number((kwh * 0.34).toFixed(2));
    const entry = {
      id: `V2G-${this.state.v2gExports.length + 1}`,
      window: '18:00-19:00',
      kwh,
      creditUsd,
      agentName,
    };
    this.state.v2gExports.push(entry);
    this.state.gridLoadPct = Math.max(35, this.state.gridLoadPct - Math.round(kwh * 0.4));
    this.state.totalSavingsUsd = Number((this.state.totalSavingsUsd + creditUsd).toFixed(2));
    return { ok: true, export: entry };
  }

  async callOptionalLlm(prompt, toolSummary) {
    if (!this.llmConfig?.endpoint || !this.llmConfig?.apiKey) return null;
    try {
      const resp = await fetch(this.llmConfig.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.llmConfig.apiKey}`,
        },
        body: JSON.stringify({
          model: this.llmConfig.model || 'gpt-4o-mini',
          messages: [
            {
              role: 'system',
              content: 'You are GridMesh Coordinator on the Open Agentic Web. Summarize the verified tool result concisely in 2 sentences.',
            },
            { role: 'user', content: `Request: ${prompt}\nVerified Tool Output: ${JSON.stringify(toolSummary)}` },
          ],
          temperature: 0.2,
        }),
      });
      if (!resp.ok) return null;
      const json = await resp.json();
      return json?.choices?.[0]?.message?.content?.trim() || null;
    } catch {
      return null;
    }
  }

  async run(userPrompt, caller = 'web-user') {
    const text = String(userPrompt || '').trim();
    const lower = text.toLowerCase();
    const kwhMatch = text.match(/(\d+)\s*kwh/i);
    const kwh = kwhMatch ? Math.max(5, Math.min(100, Number(kwhMatch[1]))) : 25;
    const trace = [];

    trace.push({
      agent: 'coordinator',
      action: 'get_grid_state',
      detail: `Inspected live microgrid (${this.state.solarSurplusKw} kW solar surplus, ${this.state.gridLoadPct}% load).`,
    });

    let resultPayload = {};
    let reply = '';

    if (lower.includes('v2g') || lower.includes('export') || lower.includes('sell') || lower.includes('discharge')) {
      const exp = this.scheduleV2gExport(kwh, caller);
      trace.push({
        agent: 'battery_dispatch',
        action: 'schedule_v2g_export',
        detail: `Scheduled ${kwh} kWh V2G export during 18:00-19:00 peak ($${exp.export.creditUsd} credit).`,
      });
      resultPayload = exp;
      reply = `Scheduled ${kwh} kWh V2G peak export (${exp.export.id}) for 18:00–19:00, earning $${exp.export.creditUsd} and trimming microgrid load to ${this.state.gridLoadPct}%.`;
    } else if (lower.includes('book') || lower.includes('reserve') || lower.includes('charge')) {
      const quote = this.quoteChargingWindow(kwh);
      trace.push({
        agent: 'tariff_negotiator',
        action: 'quote_charging_window',
        detail: quote.available
          ? `Found cleanest lowest-rate slot ${quote.recommendedSlot} (${quote.window}) at $${quote.rateUsd}/kWh (${quote.solarPct}% solar).`
          : quote.reason,
      });
      if (quote.available) {
        const booking = this.bookEvSlot(quote.recommendedSlot, caller, kwh);
        trace.push({
          agent: 'battery_dispatch',
          action: 'book_ev_slot',
          detail: `Committed ${booking.slot.id} for ${caller} (saved $${booking.savingsUsd} vs. peak tariff).`,
        });
        resultPayload = { quote, booking };
        reply = `Booked ${booking.slot.id} (${booking.slot.window}) for ${kwh} kWh at $${quote.rateUsd}/kWh (${quote.solarPct}% solar). Total cost $${quote.costUsd} — saving $${quote.savingsUsd} vs. peak!`;
      } else {
        resultPayload = { quote };
        reply = quote.reason;
      }
    } else {
      const quote = this.quoteChargingWindow(kwh);
      trace.push({
        agent: 'tariff_negotiator',
        action: 'quote_charging_window',
        detail: quote.available
          ? `Best open window is ${quote.recommendedSlot} (${quote.window}) at $${quote.rateUsd}/kWh.`
          : quote.reason,
      });
      resultPayload = { grid: this.getGridState(), quote };
      reply = quote.available
        ? `Live microgrid has ${this.state.solarSurplusKw} kW solar surplus (${this.state.carbonIntensityGPerKwh} gCO₂/kWh). Cheapest clean window is ${quote.recommendedSlot} (${quote.window}) at $${quote.rateUsd}/kWh — ask me to "book 30 kWh" or "export 15 kWh V2G".`
        : `Live microgrid has ${this.state.solarSurplusKw} kW solar surplus; all charging slots are booked, or try "export 15 kWh V2G".`;
    }

    const llmReply = await this.callOptionalLlm(text, resultPayload);
    return {
      networkId: this.manifest?.networkId || 'gridmesh-microgrid-exchange',
      mode: llmReply ? 'llm-enhanced' : 'deterministic-local',
      reply: llmReply || reply,
      trace,
      result: resultPayload,
      gridState: this.getGridState(),
    };
  }
}
