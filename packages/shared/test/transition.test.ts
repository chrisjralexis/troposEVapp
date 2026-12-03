import { describe, expect, it } from 'vitest';
import { computeIndicators, validateSubmission, type Observation } from '../src/domain/transition';

const o = (systemId: string, metric: string, technology: string, value: number | null, dataStatus: Observation['dataStatus'] = 'reported'): Observation => ({ systemId, period: '2025', metric, technology, value, dataStatus });
const ind = (list: ReturnType<typeof computeIndicators>, k: string) => list.find((x) => x.indicator === k)!;

describe('Transition indicators', () => {
  const main = [o('GD-MAIN', 'generation_mwh', 'diesel', 900), o('GD-MAIN', 'generation_mwh', 'solar_utility', 60), o('GD-MAIN', 'generation_mwh', 'solar_distributed', 40),
    o('GD-MAIN', 'generation_mwh', 'battery', 30), o('GD-MAIN', 'capacity_mw_ac', 'diesel', 50), o('GD-MAIN', 'capacity_mw_ac', 'solar_utility', 10), o('GD-MAIN', 'capacity_mw_ac', 'solar_distributed', 15)];

  it('generation share uses an explicit numerator and denominator; battery discharge is excluded', () => {
    const r = computeIndicators(main, ['GD-MAIN']);
    expect(ind(r, 're_generation_share')).toMatchObject({ value: 10, numerator: 100, denominator: 1000, status: 'calculated', inputStatus: 'reported' });
    expect(ind(r, 're_generation_share').notes.join(' ')).toMatch(/Battery discharge reported and excluded/);
    expect(ind(r, 'fossil_generation_share').value).toBe(90);
  });

  it('capacity share is a different indicator from generation share', () => {
    const r = computeIndicators(main, ['GD-MAIN']);
    expect(ind(r, 're_capacity_share')).toMatchObject({ value: 33.3, numerator: 25, denominator: 75 });
    expect(ind(r, 're_capacity_share').value).not.toBe(ind(r, 're_generation_share').value);
  });

  it('a missing system or value makes the national figure unavailable — never zero, never partial', () => {
    const r = computeIndicators(main, ['GD-MAIN', 'GD-CARRIACOU']);
    expect(ind(r, 're_generation_share')).toMatchObject({ value: null, status: 'unavailable' });
    expect(ind(r, 're_generation_share').reason).toMatch(/GD-CARRIACOU/);
    const withNull = computeIndicators([...main, o('GD-MAIN', 'generation_mwh', 'wind', null, 'unavailable')], ['GD-MAIN']);
    expect(ind(withNull, 're_generation_share').value).toBeNull();
  });

  it('an "all technologies" total is never combined with per-technology rows; alone it cannot give a renewable share', () => {
    const both = computeIndicators([...main, o('GD-MAIN', 'generation_mwh', 'all', 1000)], ['GD-MAIN']);
    expect(ind(both, 're_generation_share').value).toBe(10);
    const onlyAll = computeIndicators([o('GD-MAIN', 'generation_mwh', 'all', 1000)], ['GD-MAIN']);
    expect(ind(onlyAll, 're_generation_share')).toMatchObject({ value: null, status: 'unavailable' });
  });

  it('any simulated input labels the result simulated; storage power and energy are separate', () => {
    const r = computeIndicators([...main.map((x) => ({ ...x, dataStatus: 'simulated' as const })), o('GD-MAIN', 'storage_mw', 'battery', 5), o('GD-MAIN', 'storage_mwh', 'battery', 20)], ['GD-MAIN']);
    expect(ind(r, 're_generation_share').inputStatus).toBe('simulated');
    expect(ind(r, 'storage_capacity')).toMatchObject({ value: 5, unit: 'MW', secondary: { value: 20, unit: 'MWh' } });
  });
});

describe('submission validation', () => {
  const ctx = { systems: ['GD-MAIN', 'GD-CARRIACOU'], period: '2025' };
  const H = 'system_id,period,metric,technology,value,data_status,note';
  it('accepts a clean generation file', () => {
    const v = validateSubmission('generation', `${H}\nGD-MAIN,2025,generation_mwh,diesel,900,reported,\nGD-MAIN,2025,generation_mwh,solar_utility,60,measured,`, ctx);
    expect(v).toMatchObject({ ok: true, rowCount: 2 });
  });
  it('rejects unknown systems, wrong periods, zero-filled gaps, duplicates and battery as generation capacity', () => {
    const v = validateSubmission('capacity', `system_id,period,metric,technology,value,data_status,note
GD-XX,2025,capacity_mw_ac,diesel,50,reported,
GD-MAIN,2024,capacity_mw_ac,diesel,50,reported,
GD-MAIN,2025,capacity_mw_ac,wind,,reported,
GD-MAIN,2025,capacity_mw_ac,solar_utility,10,reported,
GD-MAIN,2025,capacity_mw_ac,solar_utility,10,reported,
GD-MAIN,2025,capacity_mw_ac,battery,5,reported,`, ctx);
    expect(v.ok).toBe(false);
    const msgs = v.issues.map((i) => `${i.line}:${i.message}`).join('\n');
    expect(msgs).toMatch(/2:unknown electricity system GD-XX/);
    expect(msgs).toMatch(/3:period 2024 is outside/);
    expect(msgs).toMatch(/4:an empty value must have data_status unavailable/);
    expect(msgs).toMatch(/6:duplicate row/);
    expect(msgs).toMatch(/7:battery capacity is reported as storage/);
  });
  it('keeps the pipeline apart: commissioned_year only for operational projects; batteries need power and energy', () => {
    const P = 'system_id,name,technology,segment,status,ac_mw,dc_mwp,storage_mw,storage_mwh,commissioned_year,data_status';
    const v = validateSubmission('projects', `${P}\nGD-MAIN,Planned PV,solar_utility,utility_scale,planned,5,6,,,2024,reported\nGD-MAIN,BESS,battery,utility_scale,operational,,,3,,2023,reported`, ctx);
    expect(v.issues.map((i) => i.message).join(' ')).toMatch(/pipeline is kept separate.*needs both storage_mw and storage_mwh|needs both storage_mw and storage_mwh/);
  });
  it('an economy-wide NDC target cannot be linked to an energy indicator', () => {
    const N = 'ndc_version,code,scope,description,conditionality,baseline_year,target_year,indicator,target_value,unit,responsible_agency,implementation_status,evidence_ref';
    const v = validateSubmission('ndc', `${N}\nNDC (synthetic),T1,economy_wide,Economy-wide reduction,conditional,2010,2030,re_generation_share,40,%,Ministry,in_progress,`, ctx);
    expect(v.issues[0]!.message).toMatch(/economy-wide target cannot be linked/);
  });
});
