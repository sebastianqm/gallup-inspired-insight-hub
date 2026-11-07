import { describe, expect, it } from "vitest";
import { readAllRows } from "./pagination";
describe("server row pagination", () => {
  it("retrieves all 1205 records across the 1000-row API limit", async () => {
    const rows = Array.from({length:1205},(_,i)=>i);
    const calls: number[][]=[];
    const result=await readAllRows(async (from,to)=>{calls.push([from,to]);return {data:rows.slice(from,to+1),error:null};});
    expect(result).toHaveLength(1205);expect(result[1204]).toBe(1204);expect(calls).toEqual([[0,999],[1000,1999]]);
  });
  it("continues when a page is exactly full", async () => {
    const rows = Array.from({length:2000},(_,i)=>i);
    let calls=0;
    const result=await readAllRows(async (from,to)=>{calls++;return {data:rows.slice(from,to+1),error:null};});
    expect(result).toHaveLength(2000);expect(calls).toBe(3);
  });
  it("never silently accepts a failed page", async () => {
    await expect(readAllRows(async ()=>({data:null,error:{message:"Read failed"}}))).rejects.toThrow("Read failed");
  });
});