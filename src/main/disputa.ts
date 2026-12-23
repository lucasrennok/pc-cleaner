// Programas que também mandam na ventoinha ou no clock. Com dois mandando, um desfaz o que o outro faz.

const CONTROLAM: [RegExp, string][] = [
	[/^control ?center|^ccenter|^gcc(service)?\.exe|gigabytecontrolcenter|^systrayapp_cc/i, 'Control Center'],
	[/^msiafterburner/i, 'MSI Afterburner'],
	[/^fancontrol/i, 'Fan Control'],
	[/^notebookfancontrol|^nbfc/i, 'NoteBook FanControl'],
	[/^clevofancontrol|^liquid_control/i, 'controle de ventoinha para Clevo'],
	[/^throttlestop/i, 'ThrottleStop'],
	[/^msi ?center|^dragon ?center/i, 'MSI Center'],
	[/^armourycrate/i, 'Armoury Crate'],
	[/^omencommandcenter/i, 'OMEN Gaming Hub'],
	[/^lenovovantage|^legionfan|^lenovo legion toolkit/i, 'Lenovo Vantage ou Legion Toolkit'],
	[/^ghelper/i, 'G-Helper'],
	[/^omenmon/i, 'OmenMon'],
	[/^predatorsense|^nitrosense/i, 'PredatorSense'],
	[/^awcc/i, 'Alienware Command Center'],
	[/^evgaprecision|^precisionx/i, 'EVGA Precision'],
	[/^argusmonitor/i, 'Argus Monitor'],
];

/** Recebe os nomes dos processos abertos, como "chrome.exe". */
export const quemDisputa = (processos: Iterable<string>): string[] => [
	...new Set([...processos].flatMap((p) => CONTROLAM.filter(([re]) => re.test(p)).map(([, nome]) => nome))),
];
