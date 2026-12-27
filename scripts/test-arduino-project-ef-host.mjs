// Host behavior checks for the actual sketches saved by the production browser.
// ESP32 rollover is covered separately: unsigned long is 64-bit on many hosts.
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readIoTDocument } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/IoTDocument.mjs';
import { recognizeArduinoProcedures } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/ArduinoProcedural.mjs';
import { createIoTSimulator } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/IoTLogic.mjs';

const dir=mkdtempSync(join(tmpdir(),'nv-ef-host-'));
try {
  writeFileSync(join(dir,'Arduino.h'),`#pragma once\n#include <string>\n#include <map>\n#include <cstdint>\n#define OUTPUT 1\n#define HIGH 1\n#define LOW 0\n#define HTTP_GET 0\n#define HTTP_POST 1\nstruct String:std::string { using std::string::string; String()=default; String(const std::string&s):std::string(s){} String(unsigned long n):std::string(std::to_string(n)){} };\ninline String operator+(const String&a,const String&b){return String(static_cast<const std::string&>(a)+static_cast<const std::string&>(b));}\nextern unsigned long clockMillis; extern int pinValue; inline unsigned long millis(){return clockMillis;} inline void pinMode(int,int){} inline void digitalWrite(int,int v){pinValue=v;}\n`);
  writeFileSync(join(dir,'WiFi.h'),'#pragma once\nstruct WiFiType { void begin(const char*,const char*,int){} }; extern WiFiType WiFi;\n');
  writeFileSync(join(dir,'WebServer.h'),`#pragma once\nstruct WebServer { int status=0;bool auth=true,headerOk=true;String reply;std::map<std::string,String> params;WebServer(int){} template<class F> void on(const char*,F){} template<class F> void on(const char*,int,F){} void begin(){} void handleClient(){} bool authenticate(const char*,const char*){return auth;} int args(){return params.size();} bool hasArg(const char*n){return params.count(n);} String arg(const char*n){return params.at(n);} String header(const char*){return headerOk?"1":"bad";} void sendHeader(const char*,const char*){} void collectHeaders(const char**,int){} void send(int s,const char*,const String&r){status=s;reply=r;} };\n`);
  for(const project of ['e','f']) {
    const source=readFileSync(`artifacts/project-${project}/project-${project}.ino`,'utf8'),model=readIoTDocument(source).model;
    const button=model.widgets.find(item=>item.type==='button'),interval=model.variables.find(item=>item.name==='blinkInterval');
    const control=model.widgets.find(item=>item.type==='slider');
    const procedures=recognizeArduinoProcedures(source,{variables:model.variables});assert.deepEqual(procedures.errors,[]);
    const sim=createIoTSimulator(model,()=>{},{procedures,autoSchedule:false});sim.start();sim.advance(100);sim.click(button.id);sim.advance(0);assert.equal(sim.snapshot().pins.LED,false);
    sim.advance(499);assert.equal(sim.snapshot().pins.LED,false);sim.advance(1);assert.equal(sim.snapshot().pins.LED,true);sim.advance(500);assert.equal(sim.snapshot().pins.LED,false);sim.advance(500);assert.equal(sim.snapshot().pins.LED,true);
    sim.advance(150);sim.click(button.id);sim.advance(0);assert.equal(sim.snapshot().pins.LED,false);sim.advance(1250);sim.click(button.id);sim.advance(0);assert.equal(sim.snapshot().pins.LED,false);sim.advance(500);assert.equal(sim.snapshot().pins.LED,true);sim.stop();assert.equal(sim.snapshot().values[interval.id],500);sim.dispose();
    const rollover=createIoTSimulator(model,()=>{},{procedures,autoSchedule:false});rollover.start();rollover.advance(4294967096);rollover.click(button.id);rollover.advance(0);rollover.advance(499);assert.equal(rollover.snapshot().pins.LED,false);rollover.advance(1);assert.equal(rollover.snapshot().pins.LED,true);rollover.dispose();
    if(control) {
      for(const duration of [50,100,250,500,1000,2000]) {const run=createIoTSimulator(model,()=>{},{procedures,autoSchedule:false});run.start();run.advance(100);run.setNumeric(control.id,duration);run.advance(0);run.click(button.id);run.advance(0);run.advance(duration-1);assert.equal(run.snapshot().pins.LED,false);run.advance(1);assert.equal(run.snapshot().pins.LED,true);run.dispose();}
      const run=createIoTSimulator(model,()=>{},{procedures,autoSchedule:false});run.start();run.advance(100);run.click(button.id);run.advance(0);run.advance(200);run.setNumeric(control.id,100);run.advance(0);assert.equal(run.snapshot().pins.LED,true);run.dispose();
    }
    const numeric=project==='f'?`server.params={{"control",${JSON.stringify(control.id)}},{"value","51"}};nv_fw_value();if(server.status!=400||blinkInterval!=500)return 20;server.params["value"]="100";server.auth=false;nv_fw_value();if(server.status!=403||blinkInterval!=500)return 21;server.auth=true;nv_fw_value();if(server.status!=200||blinkInterval!=100)return 22;clockMillis=3600;loop();if(pinValue!=LOW)return 23;`:'';
    const main=`\nunsigned long clockMillis=0;int pinValue=-1;WiFiType WiFi;\nint main(){setup();loop();if(pinValue!=LOW||blinkEnabled)return 1;clockMillis=100;server.params={{"action",${JSON.stringify(button.id)}}};server.auth=false;nv_fw_action();if(server.status!=403||blinkEnabled)return 2;server.auth=true;nv_fw_action();loop();if(!blinkEnabled||pinValue!=LOW)return 3;clockMillis=599;loop();if(pinValue!=LOW)return 4;clockMillis=600;loop();if(pinValue!=HIGH)return 5;clockMillis=1100;loop();if(pinValue!=LOW)return 6;clockMillis=1600;loop();if(pinValue!=HIGH)return 7;clockMillis=1750;nv_fw_action();loop();if(pinValue!=LOW||blinkEnabled)return 8;clockMillis=2500;loop();if(pinValue!=LOW)return 9;clockMillis=3000;nv_fw_action();loop();if(!blinkEnabled||pinValue!=LOW)return 10;clockMillis=3499;loop();if(pinValue!=LOW)return 11;clockMillis=3500;loop();if(pinValue!=HIGH)return 12;server.params.clear();nv_fw_state();if(server.status!=200||server.reply.find(${JSON.stringify('"'+interval.id+'":500')})==String::npos)return 13;${numeric}return 0;}\n`;
    writeFileSync(join(dir,'test.cpp'),'#include "Arduino.h"\n'+source+main);
    const build=spawnSync('g++',['-std=c++17','-I',dir,join(dir,'test.cpp'),'-o',join(dir,'test')],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);const run=spawnSync(join(dir,'test'),[],{encoding:'utf8'});assert.equal(run.status,0,`Project ${project.toUpperCase()} host scenario failed at step ${run.status}: ${run.stderr}`);
    console.log(`PASS: graphical Project ${project.toUpperCase()} host timing and authorization${numeric?', numeric validation':''}`);
  }
} finally { rmSync(dir,{recursive:true,force:true}); }
