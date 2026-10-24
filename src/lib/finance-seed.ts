// Synthetic demo values. Not real salaries.

export const DEMO_TEAM_FINANCIALS = [
  { team_id: "T01", avg_salary: 38000, annual_turnover: 0.45, absence_days_per_employee: 8 },
  { team_id: "T02", avg_salary: 38000, annual_turnover: 0.42, absence_days_per_employee: 8 },
  { team_id: "T03", avg_salary: 42000, annual_turnover: 0.35, absence_days_per_employee: 7 },
  { team_id: "T04", avg_salary: 42000, annual_turnover: 0.38, absence_days_per_employee: 7 },
  { team_id: "T05", avg_salary: 62000, annual_turnover: 0.18, absence_days_per_employee: 5 },
  { team_id: "T06", avg_salary: 45000, annual_turnover: 0.3, absence_days_per_employee: 9 },
  { team_id: "T07", avg_salary: 85000, annual_turnover: 0.1, absence_days_per_employee: 4 },
  { team_id: "T08", avg_salary: 45000, annual_turnover: 0.28, absence_days_per_employee: 9 },
  { team_id: "T09", avg_salary: 68000, annual_turnover: 0.16, absence_days_per_employee: 5 },
  { team_id: "T10", avg_salary: 82000, annual_turnover: 0.12, absence_days_per_employee: 4 },
  { team_id: "T11", avg_salary: 48000, annual_turnover: 0.25, absence_days_per_employee: 6 },
  { team_id: "T12", avg_salary: 70000, annual_turnover: 0.14, absence_days_per_employee: 4 },
] as const;

export const DEMO_BLOCK_COSTS = [
  { block_id: "CARE_01", format: "one_on_one", sessions: 4, materials_cost: 0 },
  { block_id: "CLR_01", format: "one_on_one", sessions: 1, materials_cost: 0 },
  { block_id: "CLR_02", format: "team_meeting", sessions: 3, materials_cost: 0 },
  { block_id: "DEV_01", format: "one_on_one", sessions: 1, materials_cost: 0 },
  { block_id: "FUP_01", format: "individual_task", sessions: 1, materials_cost: 0 },
  { block_id: "FUP_02", format: "team_meeting", sessions: 1, materials_cost: 0 },
  { block_id: "GRO_01", format: "one_on_one", sessions: 1, materials_cost: 0 },
  { block_id: "GRO_02", format: "one_on_one", sessions: 1, materials_cost: 0 },
  { block_id: "PRG_01", format: "one_on_one", sessions: 6, materials_cost: 0 },
  { block_id: "PUR_01", format: "team_meeting", sessions: 4, materials_cost: 0 },
  { block_id: "QLT_01", format: "team_meeting", sessions: 1, materials_cost: 0 },
  { block_id: "QLT_02", format: "team_meeting", sessions: 4, materials_cost: 0 },
  { block_id: "REC_01", format: "individual_task", sessions: 1, materials_cost: 0 },
  { block_id: "REC_02", format: "one_on_one", sessions: 1, materials_cost: 0 },
  { block_id: "REC_03", format: "team_meeting", sessions: 4, materials_cost: 0 },
  { block_id: "REL_01", format: "team_meeting", sessions: 4, materials_cost: 0 },
  { block_id: "RES_01", format: "team_meeting", sessions: 1, materials_cost: 0 },
  { block_id: "RES_02", format: "manager_task", sessions: 4, materials_cost: 0 },
  { block_id: "STR_01", format: "manager_task", sessions: 1, materials_cost: 0 },
  { block_id: "VOI_01", format: "team_meeting", sessions: 3, materials_cost: 0 },
] as const;
