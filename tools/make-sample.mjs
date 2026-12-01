// 生成一篇用于测试的合成论文 PDF（非真实文献，仅用于验证解析与提取流程）
import PDFDocument from 'pdfkit'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const outDir = path.join(__dirname, '..', 'sample')
fs.mkdirSync(outDir, { recursive: true })
const outPath = path.join(outDir, 'uricase-crowding-sample.pdf')

const doc = new PDFDocument({ size: 'A4', margins: { top: 62, bottom: 58, left: 64, right: 64 } })
doc.registerFont('body', 'C:/Windows/Fonts/arial.ttf')
doc.registerFont('bold', 'C:/Windows/Fonts/arialbd.ttf')
doc.pipe(fs.createWriteStream(outPath))

const BODY = 10.2
const LH = 1.45

function h1(t) {
  doc.moveDown(0.9)
  doc.font('bold').fontSize(12.4).fillColor('#111').text(t, { lineGap: 2 })
  doc.moveDown(0.35)
}
function h2(t) {
  doc.moveDown(0.5)
  doc.font('bold').fontSize(10.8).fillColor('#111').text(t)
  doc.moveDown(0.2)
}
function p(t) {
  doc.font('body').fontSize(BODY).fillColor('#222').text(t, { align: 'justify', lineGap: 2.6, paragraphGap: 6 })
}

doc.font('bold').fontSize(17).text(
  'Macromolecular Crowding by Ficoll 400 and Pluronic F-127 Modulates the Catalytic Activity of Uricase: A Fluorescence and Kinetic Study',
  { lineGap: 3 }
)
doc.moveDown(0.6)
doc.font('body').fontSize(10).fillColor('#333')
doc.text('Wei Zhang, Lin Chen, and Hiroshi Tanaka')
doc.text('School of Life Sciences, East China University of Science and Technology, Shanghai 200237, China')
doc.moveDown(0.3)
doc.fontSize(9).fillColor('#555')
doc.text('Journal of Biomolecular Kinetics 12 (2024) 447–461')
doc.text('https://doi.org/10.1016/j.jbk.2024.03.017')
doc.text('Received 11 January 2024; accepted 2 March 2024; available online 9 March 2024')
doc.moveDown(0.8)

doc.font('bold').fontSize(10).fillColor('#111').text('Abstract')
doc.font('body').fontSize(BODY - 0.4).fillColor('#222').text(
  'The effect of macromolecular crowding on the catalytic behavior of uricase remains poorly quantified at the level of individual cosolutes. Here we compared the activity of uricase from Candida sp. in the presence of Ficoll 400 and Pluronic F-127 at identical osmotic conditions. Enzymatic activity was determined by monitoring the decrease in absorbance at 293 nm at 37 °C for 30 min in 0.1 M phosphate buffer, pH 7.4. Intrinsic fluorescence was recorded with an excitation wavelength of 295 nm. Ficoll 400 increased the apparent catalytic efficiency by up to 38%, whereas Pluronic F-127 reduced it at concentrations above 5% (w/v). The results indicate that the two crowding agents act through distinct mechanisms.',
  { align: 'justify', lineGap: 2.4 }
)
doc.moveDown(0.5)
doc.fontSize(9).fillColor('#333').text('Keywords: uricase; macromolecular crowding; Ficoll 400; Pluronic F-127; fluorescence spectroscopy')

h1('1. Introduction')
p(
  'Uricase (urate oxidase, EC 1.7.3.3) catalyzes the oxidative degradation of uric acid to allantoin and hydrogen peroxide. Because the enzyme is used as a therapeutic protein and as a recognition element in uric acid biosensors, its stability and catalytic efficiency under non-ideal conditions have attracted considerable attention. In vivo, the cytosol contains 20–30% (w/v) of macromolecules, a condition usually described as macromolecular crowding.'
)
p(
  'Most in vitro characterizations of uricase are performed in dilute buffer, which does not reproduce the excluded-volume effects of the cytoplasm. Synthetic crowding agents such as Ficoll, dextran, and polyethylene glycol have therefore been used to mimic the intracellular environment. However, the reported effects are often inconsistent, partly because the concentration of the crowding agent and the ionic strength of the buffer are not matched between studies.'
)
p(
  'In this work we systematically compared two chemically distinct crowding agents, Ficoll 400 and the triblock copolymer Pluronic F-127, on the activity and tertiary structure of uricase. Steady-state kinetics, intrinsic fluorescence, and far-UV circular dichroism were combined to separate effects on substrate turnover from effects on protein conformation.'
)

h1('2. Materials and Methods')
h2('2.1. Materials')
p(
  'Uricase from Candida sp. (≥ 90%, lyophilized powder, catalog no. U0880) was purchased from Sigma-Aldrich. Uric acid (≥ 99%) and Pluronic F-127 were obtained from Sigma-Aldrich. Ficoll 400 was purchased from Cytiva. Sodium dihydrogen phosphate and disodium hydrogen phosphate (analytical grade) were supplied by Sinopharm Chemical Reagent Co. All solutions were prepared with ultrapure water (18.2 MΩ·cm).'
)
p(
  'Pluronic F-127 stock solution (10%, w/v) was prepared by dissolving the copolymer in phosphate buffer at 4 °C overnight with gentle stirring. The stock was sterilized by filtration through a 0.22 μm polyethersulfone membrane and stored at 4 °C for no longer than one week.'
)

h2('2.2. Sample preparation')
p(
  'Uricase was dissolved in 0.1 M phosphate buffer, pH 7.4, to a final concentration of 0.5 mg/mL and dialyzed against the same buffer for 12 h at 4 °C. The protein concentration was determined from the absorbance at 280 nm using an extinction coefficient of 1.06 mL·mg−1·cm−1. Working solutions were freshly diluted to 20 μg/mL immediately before each measurement.'
)
p(
  'Crowding agents were added from concentrated stocks to give final concentrations of 0, 1, 2.5, 5, and 10% (w/v) for Ficoll 400, and 0, 0.1, 0.5, 1, and 5% (w/v) for Pluronic F-127. Samples were mixed by inversion and incubated at 25 °C for 30 min before measurement. The pH of each sample was verified after addition of the crowding agent and adjusted to 7.4 when the deviation exceeded 0.05 units.'
)

h2('2.3. Uricase activity assay')
p(
  'Enzymatic activity was measured spectrophotometrically by following the decrease in absorbance at 293 nm associated with the oxidation of uric acid. The reaction mixture contained 50 μM uric acid and 20 μg/mL uricase in 0.1 M phosphate buffer, pH 7.4, in a total volume of 1.0 mL. After equilibration at 37 °C for 5 min, the reaction was initiated by adding the enzyme and the absorbance was recorded continuously for 3 min.'
)
p(
  'One unit of activity was defined as the amount of enzyme that catalyzes the oxidation of 1 μmol of uric acid per minute under the assay conditions. The initial reaction rate was calculated from the linear portion of the absorbance–time curve using a molar extinction coefficient of 12,600 M−1·cm−1 for uric acid. All assays were performed in triplicate.'
)
p(
  'For the determination of kinetic parameters, the uric acid concentration was varied from 5 to 100 μM at a fixed enzyme concentration. The Michaelis–Menten parameters were obtained by nonlinear regression. In a separate experiment, the enzyme was incubated with the crowding agents at 25 °C and aliquots were withdrawn at 0, 30, 60, and 120 min to evaluate the time-dependent loss of activity.'
)

h2('2.4. Fluorescence spectroscopy')
p(
  'Intrinsic fluorescence spectra were acquired on a Hitachi F-7000 spectrofluorometer equipped with a thermostatted cell holder. The excitation wavelength was set at 295 nm and emission spectra were recorded from 320 to 450 nm with a slit width of 5 nm for both monochromators. The protein concentration was 20 μg/mL to keep the absorbance below 0.05 at the excitation wavelength.'
)
p(
  'Background spectra of the corresponding buffer containing the same concentration of crowding agent were subtracted from each measurement. All spectra were corrected for the inner filter effect using the absorbance values at 295 nm and 340 nm. Each spectrum represents the average of three accumulations.'
)

h2('2.5. Circular dichroism')
p(
  'Far-UV circular dichroism spectra were recorded on a Jasco J-815 spectropolarimeter at 25 °C in the range of 190–260 nm using a 1 mm path-length quartz cuvette. The scan speed was 50 nm/min and each spectrum was the average of three scans. The secondary structure content was estimated from the spectra using the CONTIN algorithm.'
)

h2('2.6. Statistical analysis')
p(
  'All measurements were performed in triplicate and the results are presented as mean ± standard deviation. Statistical significance was evaluated by one-way analysis of variance followed by Tukey’s post hoc test using Origin 2021. A p value below 0.05 was considered statistically significant.'
)

h1('3. Results and Discussion')
p(
  'The catalytic activity of uricase in the presence of Ficoll 400 increased monotonically with the crowding concentration, reaching 138 ± 4% of the dilute-buffer value at 10% (w/v). In contrast, Pluronic F-127 caused a moderate activation at 0.1% (w/v) but a pronounced inhibition at 5% (w/v), where only 62 ± 3% of the initial activity remained.'
)
p(
  'The intrinsic fluorescence maximum of uricase was centered at 338 nm in dilute buffer and shifted to 334 nm in the presence of 10% (w/v) Ficoll 400, indicating a more buried tryptophan environment. Pluronic F-127 at 5% (w/v) produced a red shift to 342 nm together with a 22% decrease in fluorescence intensity, consistent with partial unfolding of the tertiary structure.'
)
p(
  'The far-UV CD spectra showed no significant change in the secondary structure composition in the presence of Ficoll 400, whereas the addition of 5% (w/v) Pluronic F-127 reduced the α-helical content from 32% to 24%. These observations suggest that the inhibition caused by Pluronic F-127 originates from a conformational perturbation rather than from substrate exclusion.'
)
p(
  'It should be noted that the viscosity of the reaction mixture increased substantially at the highest crowding concentrations, which may affect the diffusion of the substrate. A direct comparison of the two crowding agents at identical mass concentrations is therefore not straightforward.'
)

h1('4. Conclusions')
p(
  'Ficoll 400 and Pluronic F-127 exert opposite effects on the catalytic activity of uricase under otherwise identical conditions. The results highlight the importance of reporting the identity and concentration of the crowding agent when enzyme kinetics are measured in crowded media.'
)

h1('References')
doc.fontSize(8.8).fillColor('#333')
;[
  '1. Ellis, R. J. Macromolecular crowding: obvious but underappreciated. Trends Biochem. Sci. 2001, 26, 597–604.',
  '2. Zimmerman, S. B.; Minton, A. P. Macromolecular crowding: biochemical, biophysical, and physiological consequences. Annu. Rev. Biophys. Biomol. Struct. 1993, 22, 27–65.',
  '3. Chen, L.; Zhang, W. Crowding effects on therapeutic enzymes. Curr. Opin. Biotechnol. 2023, 81, 102921.',
].forEach((r) => doc.text(r, { lineGap: 1.6, paragraphGap: 3 }))

doc.addPage()
doc.font('bold').fontSize(13).text('Supporting Information')
doc.moveDown(0.4)
doc.font('body').fontSize(9.6).fillColor('#222').text(
  'Supplementary Figure S1. Emission spectra of uricase (20 μg/mL) in the presence of 0, 1, 2.5, 5, and 10% (w/v) Ficoll 400. Excitation at 295 nm, 25 °C.',
  { lineGap: 2 }
)
doc.moveDown(0.6)
doc.text(
  'Supplementary Table S1. Apparent kinetic parameters of uricase in the presence of different crowding agents. Assays were performed in 0.1 M phosphate buffer, pH 7.4, at 37 °C.',
  { lineGap: 2 }
)
doc.moveDown(0.6)
doc.text(
  'Supplementary Methods. Far-UV CD spectra were deconvoluted with the CONTIN algorithm implemented in the Jasco Spectra Manager software. The protein concentration used for CD measurements was 0.2 mg/mL in a 1 mm quartz cuvette.',
  { lineGap: 2 }
)

doc.end()
setTimeout(() => {
  const st = fs.statSync(outPath)
  console.log('written', outPath, st.size)
}, 600)
