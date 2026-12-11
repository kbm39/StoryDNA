---
name: "manuscript-audit-memo"
description: "Use when delivering any review, audit or editorial pass of a K.B. Martin manuscript (Rule 8, Rules 30 to 39, cold reads): builds the standard audit memo as a verified Word file."
---

# Manuscript audit memo

The standard deliverable for every review of a K.B. Martin manuscript. The author approved this format on October 6, 2026 (The Reckoning, REVISED-37) and asked that it be standard. The project instructions (Rules 8, 34, 37 and the rest) say what a review must find. This skill says how the result is written up, checked and delivered.

House rules that apply to the memo itself: no em dashes, en dashes or double hyphens anywhere, including tables, BEFORE and AFTER pairs and any proposed wording (driver.py refuses to build if one appears); define every term of art on first use; deliver as .docx; timestamp in the form `Generated: October 6, 2026, 8:04 PM PT`; never reproduce the author's contact block from the title page; decisions belong to the author, so every fix is a proposal.

## What the memo contains, in this order

1. **Title block.** Book title, the kind of review, the exact manuscript filename, word and paragraph counts, timestamp.
2. **At a glance.** One table: grade, verdict, coverage, ledger check result, pacing verdicts (how many chapters Hold, Tighten, Cut or Expand), over-explanation count, size of the edit list, what blocks submission, and whether any manuscript file changed.
3. **Terms used in this report.** One table. Always define: the paragraph mark, EL (Edit List item), L numbers (ledger index), ledger keep, cold read, slug, straggler, residue, plant and pay, gloss, join, close third, holder, stock line, traced forward. Add any other term the memo uses.
4. **Section 0, Full-Read Confirmation (Rule 34).** State plainly what was read in full, and in a separate bold-led list what was NOT read (bible page bodies, other books searched and not read, any workspace reset).
5. **Sections 1 to 9 of Rule 8,** in the rule's order: grade and verdict (including the grade's movement from the ledger check); what is working; what is not working; continuity and canon audit (tables with columns Location, Finding, Conflicts with, EL); style rule violations (a counts table; the over-explanation list goes in its own section, below); character voice distinction (table: Character, Verdict, Evidence); arc execution; prioritized edit list; final recommendation.
6. **AI-Tell Audit (Rule 15), POV-Clarity Audit (Rules 29 and 28), Word and Phrase Frequency Audit (Rule 36), Chapter-by-Chapter Pacing Evaluation (Rule 30), Over-Explanation Audit (Rules 32 and 39),** each its own numbered section, in that order. All five are required in every memo, whether or not the author asked for them.
   - **Chapter-by-Chapter Pacing Evaluation.** One table, one row per chapter in order, prologue and epilogue included. Columns: Chapter, Paragraphs, Words (and share of the book), The chapter's job (one line), Verdict (Holds, Tighten, Cut or Expand), Problem (with paragraph numbers), Fix. Below the table: the three longest chapters and whether each earns its length; any run of consecutive chapters where momentum stalls. Every flag is reread in its full context before it is listed, and withdrawn if it does not hold. Material the ledger records as added or kept on purpose is never cut by formula; a proposal to trim it is labeled a challenge, with the entry and its date. Findings feed the edit list and the grade.
   - **Over-Explanation Audit.** Every sentence that tells the reader what a detail or an action already showed, under Rule 39's six patterns: (1) verdict after a concrete beat; (2) restatement of a fact just delivered; (3) gloss on a gesture, silence or tone; (4) pre-explanation of what follows; (5) authorial summary at a scene's close; (6) explanation of an action already performed on the page (why the character did it, what it achieved, what it revealed), including emotion labels ("broken," "hollow," "holding himself together") after a physical beat already showed the feeling. Rule 32's "that meant / which meant" hits are included. One numbered table: Paragraph, Sentence, Pattern, Reason, Recommend (cut or keep). Cuts only, no new words, every join reread. Exempt: ledger keeps, Rule 18 voice maxims, deductions that add information, orienting glosses for a new character. Close with a count by chapter and the total words the cuts would remove.
7. **Appendix A, coverage table.** Every chapter: paragraph range, final sentence quoted, one mid-chapter detail. List the reading ranges and confirm continuity.
8. **Appendix B, ledger check (Rule 37).** What was read; the result in numbers; a table of dropped points that would have moved the grade, each with its ledger entry; a table of challenges to settled decisions (Entry, What it settled, New evidence, Where); rulings settled and not yet fully on the page; entries still undecided; effect on the grade.
9. **Appendix C, bible defects.** Labeled as not weighed against the manuscript.
10. **Appendix D, cross-book conflicts.** Labeled as not weighed. Table: The target book, The other book, Question for the author.
11. **Further appendices** for any long supporting list an item points to.
12. **Close of Session (Rule 37).** Manuscript file status and handoff; ledger entries written or pending; bible update status (Rule 10); files delivered; the one next step.

## The edit list

- Tiers: Tier 1 logic a cold reader will stop on; Tier 2 continuity, each with a small fix; Tier 3 voice and pattern passes; Tier 4 polish as one table (Ch, paragraph, Problem, Fix), numbered as the last item.
- Every item has a number, a title that states the problem, and its locations.
- Every fix is shown as a BEFORE and AFTER pair with the paragraph number. Bold in BEFORE marks the words that change or go. Bold in AFTER marks words that are new.
- Offer the cut first. If a fix needs words that are not on the page, say so, flag it as new material, and ask (Rule 17).
- Every proposed cut carries a **Join check** note (grammar, pronoun clarity, and rhythm across the cut, reread in place) and a **Story check** note (no plant or payoff, characterization, voice marker, humor, thematic weight, or texture-giving detail lost), per Rule 43. A cut that fails either check is withdrawn or revised, not offered. Never fix a cut's damage with a further cut; restore or rethink it.
- After the pair, a **Traced forward** note (Rule 38) and, where one exists, a **Gap that remains** note.
- Lettered options with one marked recommended. "Leave as is" is always an option.
- Where a finding touches a ledger entry, name the entry and say whether it is a straggler, a collision between two entries, or a challenge.
- Continuity rows that have no fix possible from the page are marked Note, not given an invented fix.

## Method

1. Build the paragraph index: the non-blank lines of the project copy, counted from 1. Save `paras.json` (a list of strings). State the total.
2. Build the chapter map at the same time: each chapter's heading, paragraph range and word count (sum the words of its paragraphs). The pacing table and the coverage table both use it.
3. Read in gapless ranges of about three chapters per turn. Keep a working notes file in the outputs folder and append to it every range: clock, stated facts, final sentences, mid-chapter details, candidates, and the points checked and dropped under Rule 37 with their ledger entries.
4. Pull the whole Resolved-Decisions Ledger from Notion to `ledger.json` (a list of objects, one per entry, in date order; the position in the list is the L number). Deliver a text snapshot of it with the memo so the L numbers can be looked up.
5. Gather all material before writing. Then write the memo content as Python part files (`part1.py`, `part2.py`, ...) that call the helpers below. Inline bold is `**like this**`. Table column widths are in DXA and must sum to 9360.
6. Run `driver.py`, then `verify.py` with the ledger. Fix every BEFORE MISMATCH and NOT IN MANUSCRIPT line that is meant to be a quotation (proposed replacement wording will also be listed there and is expected). Read every LEDGER WORDING hit in the ledger itself: if the entry already decided the point, drop the finding or relabel it as a challenge, and say in Appendix B what was dropped at this stage.
7. Run `build.js`, validate, render to PDF, and look at sample pages before delivering.
8. Deliver the .docx, the working notes and the ledger snapshot together. The chat reply is short: grade, verdict, what holds the grade, the close-of-session statement, the one next step.

## helpers.py

```python
B=[]
def title(t,sub,meta): B.append({"t":"title","title":t,"sub":sub,"meta":meta+["@@TIMESTAMP@@"]})
def h1(x): B.append({"t":"h1","x":x})
def h2(x): B.append({"t":"h2","x":x})
def h3(x): B.append({"t":"h3","x":x})
def p(x): B.append({"t":"p","x":x})
def bl(items): B.append({"t":"bullets","items":items})
def tb(cols,rows): B.append({"t":"table","cols":cols,"rows":rows})
def item(n,title,where): B.append({"t":"item","n":n,"title":title,"where":where})
def bap(para,before,after): B.append({"t":"ba","para":para,"before":before,"after":after})
def opt(items): B.append({"t":"options","items":items})
```

The first row of every table is its header. `bap` takes the paragraph number, the exact BEFORE text with the changing words in bold, and the AFTER text (or a note such as "(cut the paragraph)").

## driver.py

```python
# usage: python3 driver.py <dir with helpers.py and part1.py, part2.py, ...>
import json,re,sys,os,datetime
from zoneinfo import ZoneInfo
d=sys.argv[1]; ns={}
exec(open(os.path.join(d,'helpers.py'),encoding='utf-8').read(),ns)
for f in sorted((f for f in os.listdir(d) if re.match(r'part\d+\.py$',f)),key=lambda f:int(re.findall(r'\d+',f)[0])):
    exec(open(os.path.join(d,f),encoding='utf-8').read(),ns)
n=datetime.datetime.now(ZoneInfo('America/Los_Angeles'))
ts='Generated: %s %d, %d, %d:%02d %s PT'%(n.strftime('%B'),n.day,n.year,(n.hour%12) or 12,n.minute,'AM' if n.hour<12 else 'PM')
s=json.dumps(ns['B'],ensure_ascii=False).replace('@@TIMESTAMP@@',ts)
assert '—' not in s and '–' not in s and '--' not in s,'em dash, en dash or double hyphen in report text'
open(os.path.join(d,'blocks.json'),'w',encoding='utf-8').write(s)
print(len(ns['B']),'blocks;',ts)
```

## verify.py

```python
# usage: python3 verify.py paras.json blocks.json [ledger.json]
import json,re,sys
P=json.load(open(sys.argv[1])); B=json.load(open(sys.argv[2]))
def norm(s):
    for a,b in (('’',"'"),('‘',"'"),('“','"'),('”','"'),('…','...'),('*','')): s=s.replace(a,b)
    return re.sub(r'\s+',' ',s)
NP=[norm(x) for x in P]; FULL=' \n '.join(NP).lower()
def units(b):
    if b['t']=='table': return [' | '.join(r) for r in b['rows'][1:]]
    if b['t'] in('bullets','options'): return b['items']
    if b['t']=='ba': return ['¶%s %s'%(b['para'],b['before'])]
    if b['t']=='item': return [b['title']+' '+b['where']]
    return [b['x']] if 'x' in b else []
def quotes(u):
    for q in re.findall(r'“([^”]+)”',u.replace('**','')):
        for piece in q.split('...'):
            piece=norm(piece).strip().rstrip('.,;:!?')
            if len(piece.split())>=3: yield piece
# 1. every BEFORE line must sit in its paragraph, word for word
for b in B:
    if b['t']=='ba' and norm(b['before'].replace('**','')) not in NP[b['para']-1]:
        print('BEFORE MISMATCH ¶%d: %s'%(b['para'],b['before'][:90]))
# 2. every quotation must exist; 3. it must sit within two paragraphs of a cited number
for bi,b in enumerate(B):
    for u in units(b):
        refs=[(int(m.group(1)),int(m.group(2) or m.group(1))) for m in re.finditer(r'¶(\d+)(?: to ¶(\d+))?',u)]
        for q in quotes(u):
            occ=[i+1 for i,x in enumerate(NP) if q.lower() in x.lower()]
            if not occ: print('NOT IN MANUSCRIPT [block %d]: %s'%(bi,q[:90]))
            elif refs and not any(a-2<=o<=z+2 for o in occ for a,z in refs):
                print('CITED ELSEWHERE [block %d]: "%s" is at %s, cited %s'%(bi,q[:50],occ[:4],refs[:4]))
# 4. ledger cross-check: any quoted or cut wording that also appears in a ledger entry
if len(sys.argv)>3:
    L=json.load(open(sys.argv[3]))
    tok=lambda s: re.findall(r"[a-z']+",norm(s).lower())
    LT=[' '.join(tok(' '.join(str(v) for v in r.values()))) for r in L]
    seen=set()
    for b in B:
        segs=re.findall(r'\*\*(.+?)\*\*',b['before']) if b['t']=='ba' else [q for u in units(b) for q in quotes(u)]
        for s in segs:
            w=tok(s); k=min(5,len(w))
            if k<3 or s in seen: continue
            seen.add(s)
            sh=[' '.join(w[i:i+k]) for i in range(len(w)-k+1)]
            hits=[i+1 for i,t in enumerate(LT) if any(x in t for x in sh)]
            if hits: print('LEDGER WORDING: "%s" -> entries %s'%(s[:60],hits))
print('verify done')
```

Reading the output: CITED ELSEWHERE is often harmless (a quote discussed next to a different paragraph number) and needs only a glance. NOT IN MANUSCRIPT lists real misquotes together with proposed new wording, ledger quotes and zero-count phrases; check each one. LEDGER WORDING is the anti-relitigation net: on its first use it caught four findings that had already been decided.

## build.js

`docx` is preinstalled. US Letter, one-inch margins, Arial.

```javascript
// usage: node build.js blocks.json out.docx "Running header text"
const fs=require('fs');
const {Document,Packer,Paragraph,TextRun,Table,TableRow,TableCell,Header,Footer,AlignmentType,LevelFormat,HeadingLevel,BorderStyle,WidthType,ShadingType,PageNumber}=require('docx');
const B=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),OUT=process.argv[3],HEAD=process.argv[4]||'';
const F='Arial',INK='1F2A37',MUTE='5B6770',RULE='B8C2CC';
const runs=(t,base)=>{const o=[];String(t).split('**').forEach((s,i)=>{if(s)o.push(new TextRun(Object.assign({text:s,font:F},base,i%2?{bold:true}:{})));});return o.length?o:[new TextRun({text:'',font:F})];};
const bd={style:BorderStyle.SINGLE,size:4,color:RULE},borders={top:bd,bottom:bd,left:bd,right:bd},mg={top:60,bottom:60,left:100,right:100};
const fill=c=>({fill:c,type:ShadingType.CLEAR,color:'auto'});
const cell=(w,kids,shade)=>new TableCell({borders,width:{size:w,type:WidthType.DXA},margins:mg,shading:shade?fill(shade):undefined,children:kids});
const gap=n=>new Paragraph({spacing:{after:n},children:[]});
function table(cols,rows){return new Table({width:{size:cols.reduce((a,b)=>a+b,0),type:WidthType.DXA},columnWidths:cols,
  rows:rows.map((r,ri)=>new TableRow({tableHeader:ri===0,cantSplit:true,children:r.map((c,ci)=>cell(cols[ci],
    [new Paragraph({spacing:{after:0,line:252},children:runs(c,{size:18,color:INK,bold:ri===0?true:undefined})})],ri===0?'E3E9EF':null))}))});}
function ba(b){const cols=[1300,8060];const row=(labels,text,keep)=>new TableRow({cantSplit:true,children:[
  cell(cols[0],labels.map(l=>new Paragraph({keepNext:keep,spacing:{after:0},children:[new TextRun({text:l,font:F,size:16,bold:true,color:MUTE})]})),'F1F4F7'),
  cell(cols[1],[new Paragraph({keepNext:keep,spacing:{after:0,line:264},children:runs(text,{size:20,color:INK})})])]});
  return new Table({width:{size:9360,type:WidthType.DXA},columnWidths:cols,rows:[row(['BEFORE','¶'+b.para],b.before,true),row(['AFTER'],b.after,false)]});}
const body={size:21,color:INK},kids=[];
for(const b of B){
  if(b.t==='title'){
    kids.push(new Paragraph({spacing:{after:60},children:[new TextRun({text:b.title,font:F,size:52,bold:true,color:INK})]}));
    kids.push(new Paragraph({spacing:{after:160},border:{bottom:{style:BorderStyle.SINGLE,size:8,color:INK,space:6}},children:[new TextRun({text:b.sub,font:F,size:26,color:MUTE})]}));
    b.meta.forEach(m=>kids.push(new Paragraph({spacing:{after:40},children:[new TextRun({text:m,font:F,size:19,color:MUTE})]})));kids.push(gap(160));
  }else if(b.t==='h1'||b.t==='h2'||b.t==='h3'){
    kids.push(new Paragraph({heading:{h1:HeadingLevel.HEADING_1,h2:HeadingLevel.HEADING_2,h3:HeadingLevel.HEADING_3}[b.t],children:[new TextRun({text:b.x,font:F})]}));
  }else if(b.t==='p'){kids.push(new Paragraph({spacing:{after:120,line:276},children:runs(b.x,body)}));
  }else if(b.t==='bullets'){b.items.forEach(i=>kids.push(new Paragraph({numbering:{reference:'bullets',level:0},spacing:{after:80,line:276},children:runs(i,body)})));kids.push(gap(40));
  }else if(b.t==='options'){b.items.forEach(i=>kids.push(new Paragraph({indent:{left:360},spacing:{after:70,line:270},children:runs(i,body)})));kids.push(gap(60));
  }else if(b.t==='table'){kids.push(table(b.cols,b.rows));kids.push(gap(140));
  }else if(b.t==='ba'){kids.push(ba(b));kids.push(gap(100));
  }else if(b.t==='item'){
    kids.push(new Paragraph({keepNext:true,spacing:{before:240,after:30},border:{top:{style:BorderStyle.SINGLE,size:4,color:RULE,space:6}},children:[
      new TextRun({text:'Item '+b.n+'. ',font:F,size:23,bold:true,color:MUTE}),new TextRun({text:b.title,font:F,size:23,bold:true,color:INK})]}));
    kids.push(new Paragraph({keepNext:true,spacing:{after:100},children:[new TextRun({text:b.where,font:F,size:18,color:MUTE})]}));
  }else throw new Error('unknown block '+b.t);
}
const hs=(id,name,size,color,before,after,lvl)=>({id,name,basedOn:'Normal',next:'Normal',quickFormat:true,run:{size,bold:true,font:F,color},paragraph:{spacing:{before,after},outlineLevel:lvl,keepNext:true}});
const small=t=>new TextRun(Object.assign({font:F,size:16,color:MUTE},t));
const doc=new Document({styles:{default:{document:{run:{font:F,size:21}}},paragraphStyles:[hs('Heading1','Heading 1',32,INK,420,160,0),hs('Heading2','Heading 2',26,INK,300,120,1),hs('Heading3','Heading 3',22,MUTE,220,100,2)]},
  numbering:{config:[{reference:'bullets',levels:[{level:0,format:LevelFormat.BULLET,text:'•',alignment:AlignmentType.LEFT,style:{paragraph:{indent:{left:500,hanging:260}}}}]}]},
  sections:[{properties:{page:{size:{width:12240,height:15840},margin:{top:1440,right:1440,bottom:1300,left:1440}}},
    headers:{default:new Header({children:[new Paragraph({alignment:AlignmentType.RIGHT,children:[small({text:HEAD})]})]})},
    footers:{default:new Footer({children:[new Paragraph({alignment:AlignmentType.CENTER,children:[small({text:'Page '}),small({children:[PageNumber.CURRENT]})]})]})},
    children:kids}]});
Packer.toBuffer(doc).then(buf=>{fs.writeFileSync(OUT,buf);console.log('wrote',OUT,buf.length);});
```

After building, validate and render with the docx skill's scripts (`scripts/office/validate.py`, then `scripts/office/soffice.py --headless --convert-to pdf`, then `pdftoppm`) and look at the pages. Check the rendered text once more for dashes and for the author's contact details.

## Before delivering, confirm

- The memo says what was not read as plainly as what was.
- The pacing table has a row for every chapter, prologue and epilogue included, and the over-explanation table has its count by chapter. A memo missing either section is incomplete.
- No em dash, en dash or double hyphen appears anywhere in the memo or in any proposed wording.
- The grade was computed after the ledger check, and the memo says whether it moved.
- Every challenge to a settled decision is labeled as a challenge, with the entry, its date and the new evidence.
- Bible and cross-book defects are in their own appendices and carry no weight in the grade.
- No fix invents canon. Anything that needs new words is flagged and asked.
- Every proposed cut shows its Join check and Story check (Rule 43).
- The close-of-session statement names the manuscript file status, the ledger status and the next step.