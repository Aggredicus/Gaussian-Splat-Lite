// This checks the recorded review disposition, not the legal merits of a review.
export const requiredRightsItems = ["lcc2", "junkshop", "dependencies", "other-assets"];
export function releaseBlockers(record) {
  const blockers=[];
  if(record?.schema!=="gsl-release-rights"||record.version!==1||!Array.isArray(record.items))return ["Invalid release rights register"];
  const seen=new Set();
  for(const item of record.items){
    if(!item||typeof item.id!=="string"||!item.id||seen.has(item.id)){blockers.push("Malformed or duplicate rights item");continue;}
    seen.add(item.id);
    if(!["approved","excluded"].includes(item.status))blockers.push(item.id+": "+(item.status??"missing status"));
    else if(!["reviewer","reviewDate","evidenceRef","reviewedRef"].every(key=>typeof item[key]==="string"&&item[key].trim())||!/^\d{4}-\d{2}-\d{2}$/.test(item.reviewDate)||typeof item.scope!=="string"||!item.scope.trim())blockers.push(item.id+": missing review evidence");
  }
  for(const id of requiredRightsItems)if(!seen.has(id))blockers.push("Missing required rights item: "+id);
  return blockers;
}
