import { useWorkspace } from "../state/workspace";
import { formatLength,parseLength,FT } from "../core/units";
export const formatDisplay=(ticks:number)=>formatLength(ticks,useWorkspace.getState().unit);
export const parseDisplay=(text:string)=>parseLength(text,useWorkspace.getState().unit);
export const formatArea=(squareFeet:number)=>useWorkspace.getState().unit==="imperial"||useWorkspace.getState().unit==="inches"
  ? squareFeet.toLocaleString(undefined,{maximumFractionDigits:2})+" sq ft"
  : (squareFeet*0.09290304).toLocaleString(undefined,{maximumFractionDigits:2})+" m²";
export const formatDistance=(feet:number)=>formatDisplay(feet*FT);
