'use strict';

const API = 'https://fipe.parallelum.com.br/api/v2';
const byId = (id) => document.getElementById(id);
const fields = ['tipo', 'marca', 'modelo', 'ano'].map(byId);
const placeholders = fields.map((field) => field.options[0].text);
const form = byId('vehicle-form');
const submit = byId('submit');
const result = byId('resultado');
const status = byId('status');
const retry = byId('retry');
const historyRetry = byId('history-retry');
const historyStatus = byId('history-status');
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const axisPrice = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const months = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const names = ['tipo', 'marcas', 'modelos', 'anos'];
const routes = ['', '/brands', '/models', '/years'];
let mainRequest;
let retryAction;
let historyRequest;
let referencesCache;

async function request(path, signal) {
    const response = await fetch(API + path, { signal });
    if (!response.ok) throw Object.assign(new Error('Não foi possível consultar a FIPE.'), { status: response.status });
    return response.json();
}

function feedback(message = '', action = null) {
    status.textContent = message;
    retryAction = action;
    retry.hidden = !action;
    byId('feedback').toggleAttribute('data-error', Boolean(action));
}

function errorMessage(error) {
    if (error.status === 429) return 'A API atingiu o limite de consultas. Tente novamente mais tarde.';
    if (error.status === 404) return 'A FIPE não encontrou dados para esta seleção.';
    return 'Não foi possível consultar a FIPE agora.';
}

function resetField(field, index) {
    field.replaceChildren(new Option(placeholders[index], ''));
    field.disabled = true;
}

function selectionPath(lastIndex) {
    return fields.slice(0, lastIndex + 1).map((field, index) => routes[index] + '/' + encodeURIComponent(field.value)).join('');
}

function cancelHistory() {
    historyRequest?.abort();
    byId('history-data').hidden = true;
    byId('history-trend').hidden = true;
    historyRetry.hidden = true;
    historyStatus.textContent = '';
}

async function loadOptions(index) {
    const controller = new AbortController();
    mainRequest = controller;
    const field = fields[index];
    feedback('Carregando ' + names[index] + '…');
    try {
        const data = await request(selectionPath(index - 1) + routes[index], controller.signal);
        if (controller.signal.aborted) return;
        if (!Array.isArray(data)) throw new Error('Resposta inválida.');
        const options = data.filter(({ code, name }) => code && typeof name === 'string').map(({ code, name }) => new Option(name, code));
        if (!options.length) {
            feedback('Nenhuma opção disponível para esta seleção.');
            return;
        }
        field.append(...options);
        field.disabled = false;
        feedback();
    } catch (error) {
        if (!controller.signal.aborted) feedback(errorMessage(error), () => loadOptions(index));
    }
}

fields.forEach((field, index) => {
    field.addEventListener('change', () => {
        mainRequest?.abort();
        cancelHistory();
        result.hidden = true;
        fields.slice(index + 1).forEach((next, offset) => resetField(next, index + offset + 1));
        submit.disabled = !fields.every(({ value }) => value);
        feedback();
        if (field.value && index < fields.length - 1) loadOptions(index + 1);
    });
});

retry.addEventListener('click', () => {
    const action = retryAction;
    if (action) action();
});

function priceNumber(price) {
    if (typeof price !== 'string' || !/^R\$\s*[\d.]+,\d{2}$/.test(price)) return null;
    const value = Number(price.replace(/[R$\s.]/g, '').replace(',', '.'));
    return value > 0 ? value : null;
}

function monthIndex(label) {
    const match = typeof label === 'string' && label.trim().toLowerCase().match(/^([a-zç]+)(?:\s*\/\s*|\s+(?:de\s+)?)(\d{4})$/);
    if (!match) return null;
    const index = months.indexOf(match[1]);
    return index < 0 ? null : Number(match[2]) * 12 + index;
}

function monthName(index) {
    return months[index % 12] + ' de ' + Math.floor(index / 12);
}

function shortMonth(index) {
    return months[index % 12].slice(0, 3) + '/' + String(Math.floor(index / 12)).slice(-2);
}

function svgElement(tag, attributes, text) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    if (text) element.textContent = text;
    return element;
}

function drawChart(series) {
    const prices = series.flatMap(({ value }) => value === null ? [] : [value]);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const padding = Math.max((max - min) * .2, max * .005);
    const step = Math.max(1, Math.round((max - min + padding * 2) / 3));
    const bottom = Math.max(0, Math.floor((min - padding) / step) * step);
    const top = Math.ceil((max + padding) / step) * step;
    const svg = svgElement('svg', { viewBox: '0 0 400 176', role: 'presentation' });
    const x = (i) => 74 + i * 60;
    const y = (value) => 140 - 118 * (value - bottom) / (top - bottom);

    for (let i = 0; i <= 3; i += 1) {
        const price = bottom + (top - bottom) * i / 3;
        const row = y(price);
        svg.append(svgElement('line', { x1: 62, x2: 388, y1: row, y2: row, stroke: '#d7dce2' }));
        svg.append(svgElement('text', { x: 57, y: row + 3, 'text-anchor': 'end' }, axisPrice.format(price)));
    }

    series.forEach(({ index, value }, position) => {
        svg.append(svgElement('text', { x: x(position), y: 163, 'text-anchor': 'middle' }, shortMonth(index)));
        if (value === null) return;
        const prior = series[position - 1];
        if (prior && prior.value !== null) {
            svg.append(svgElement('line', { x1: x(position - 1), y1: y(prior.value), x2: x(position), y2: y(value), stroke: '#265eaa', 'stroke-width': 2.5 }));
        }
        svg.append(svgElement('circle', { cx: x(position), cy: y(value), r: 3.5, fill: '#265eaa' }));
    });
    byId('history-chart').replaceChildren(svg);
}

function renderHistory(series) {
    const rows = series.map(({ index, value }, i) => {
        const previous = series[i - 1]?.value ?? null;
        const difference = value !== null && previous !== null ? percent.format(value / previous - 1) : '—';
        const row = document.createElement('tr');
        for (const data of [monthName(index), value === null ? 'Indisponível' : currency.format(value), difference]) {
            row.insertCell().textContent = data;
        }
        return row;
    });
    byId('history-rows').replaceChildren(...rows);
    drawChart(series);
    byId('history-data').hidden = false;

    const previous = series.at(-2).value;
    const latest = series.at(-1).value;
    if (previous === null || latest === null) return;
    const trend = byId('history-trend');
    const variation = latest / previous - 1;
    const direction = latest > previous ? 'Valorizou' : latest < previous ? 'Desvalorizou' : 'Sem variação';
    trend.dataset.trend = latest > previous ? 'up' : latest < previous ? 'down' : 'flat';
    trend.textContent = direction + ' · ' + percent.format(variation) + ' no mês';
    trend.hidden = false;
}

async function loadHistory(type, year, vehicle) {
    cancelHistory();
    const controller = new AbortController();
    historyRequest = controller;
    const { signal } = controller;
    historyRetry.onclick = () => loadHistory(type, year, vehicle);
    historyStatus.textContent = 'Buscando os preços dos meses anteriores…';
    try {
        const latest = monthIndex(vehicle.referenceMonth);
        const currentPrice = priceNumber(vehicle.price);
        if (latest === null || currentPrice === null || !vehicle.codeFipe) throw new Error('Referência inválida.');
        if (!referencesCache) {
            const references = await request('/references', signal);
            if (!Array.isArray(references)) throw new Error('Referências indisponíveis.');
            referencesCache = new Map(references.map(({ month, code }) => [monthIndex(month), code]));
        }
        const endpoint = '/' + encodeURIComponent(type) + '/' + encodeURIComponent(vehicle.codeFipe) + '/years/' + encodeURIComponent(year);
        const range = Array.from({ length: 6 }, (_, i) => latest - 5 + i);
        const series = await Promise.all(range.map(async (index) => {
            if (index === latest) return { index, value: currentPrice };
            const code = referencesCache.get(index);
            if (!code) return { index, value: null };
            try {
                const item = await request(endpoint + '?reference=' + encodeURIComponent(code), signal);
                const value = monthIndex(item.referenceMonth) === index ? priceNumber(item.price) : null;
                return { index, value };
            } catch (error) {
                return { index, value: null, error: error.status ?? 'network' };
            }
        }));
        if (signal.aborted) return;
        const available = series.filter(({ value }) => value !== null).length;
        const limited = series.some(({ error }) => error === 429);
        const retryable = series.some(({ error }) => error && error !== 404);
        if (available < 2) {
            historyStatus.textContent = limited ? errorMessage({ status: 429 }) : 'A FIPE não retornou meses anteriores suficientes para comparar.';
        } else {
            renderHistory(series);
            historyStatus.textContent = available < series.length ? 'Alguns meses estão indisponíveis. A variação mensal compara apenas meses consecutivos com preço.' : '';
            if (limited) historyStatus.textContent += ' ' + errorMessage({ status: 429 });
        }
        historyRetry.hidden = !retryable;
    } catch (error) {
        if (signal.aborted) return;
        historyStatus.textContent = errorMessage(error) + ' O valor atual continua disponível acima.';
        historyRetry.hidden = false;
    }
}

async function consult() {
    if (fields.some(({ value }) => !value)) return;
    mainRequest?.abort();
    cancelHistory();
    const controller = new AbortController();
    mainRequest = controller;
    const type = fields[0].value;
    const year = fields[3].value;
    const path = selectionPath(3);
    submit.disabled = true;
    result.hidden = true;
    feedback('Consultando o valor de referência…');
    try {
        const vehicle = await request(path, controller.signal);
        if (controller.signal.aborted) return;
        if (priceNumber(vehicle.price) === null || !vehicle.brand || !vehicle.model || !vehicle.referenceMonth) throw new Error('Dados incompletos.');
        const name = vehicle.model.toLowerCase().startsWith(vehicle.brand.toLowerCase() + ' ') ? vehicle.model : vehicle.brand + ' ' + vehicle.model;
        const modelYear = String(vehicle.modelYear) === '32000' ? 'Zero km' : (vehicle.modelYear ?? '—');
        const title = byId('resVeiculo');
        title.textContent = name;
        byId('resAno').textContent = modelYear;
        byId('resCombustivel').textContent = vehicle.fuel || '—';
        byId('resCodigo').textContent = vehicle.codeFipe || '—';
        byId('resPreco').textContent = vehicle.price;
        byId('resRef').textContent = 'Referência: ' + vehicle.referenceMonth;
        const message = ['FIPE Fácil', name + ' · ' + modelYear, vehicle.price, 'Referência: ' + vehicle.referenceMonth, window.location.href.split('#')[0]].join('\n');
        byId('btnWhatsapp').href = 'https://wa.me/?text=' + encodeURIComponent(message);
        result.hidden = false;
        feedback();
        title.focus();
        loadHistory(type, year, vehicle);
    } catch (error) {
        if (!controller.signal.aborted) feedback(errorMessage(error), consult);
    } finally {
        if (!controller.signal.aborted) submit.disabled = false;
    }
}

form.addEventListener('submit', (event) => {
    event.preventDefault();
    consult();
});
