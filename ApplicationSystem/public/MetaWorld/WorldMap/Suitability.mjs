// Cheap shared rule diagnostics. Footprint/body clearance remains the final spawn-only check.
export function ruleSuitability(rule,{valid,biome,elevation,slope,inWater,waterDistance=Infinity,hour=0,distance=0,local=[0,0],population=0,localPopulation=0}){
 const reasons=[];
 if(!valid)reasons.push('source');if(!rule.enabled)reasons.push('disabled');if(!rule.biomes.includes(biome))reasons.push('biome');
 if(elevation<rule.minElevation||elevation>rule.maxElevation||slope>rule.maxSlope||inWater||rule.waterDistance>0&&waterDistance>rule.waterDistance||rule.exclusions.some(e=>Math.hypot(local[0]-e[0],local[1]-e[1])<e[2]))reasons.push('environment');
 if(rule.startHour!==rule.endHour&&(rule.startHour<rule.endHour?hour<rule.startHour||hour>=rule.endHour:hour<rule.startHour&&hour>=rule.endHour))reasons.push('time');
 if(distance<rule.minDistance||distance>rule.maxDistance)reasons.push('player-distance');if(population>=rule.worldCap||localPopulation>=rule.localCap)reasons.push('population-cap');
 if(rule.rate===0||rule.probability===0)reasons.push('zero-opportunities');return {eligible:reasons.length===0,reasons,clearance:'not-tested'};
}
