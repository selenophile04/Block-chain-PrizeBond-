const OFFICIAL_BDT_RATE = 236367.44;
const OFFICIAL_SERIES_COUNT = 84;
const BN_DIGITS = ['\u09E6', '\u09E7', '\u09E8', '\u09E9', '\u09EA', '\u09EB', '\u09EC', '\u09ED', '\u09EE', '\u09EF'];

function bnNumber(value) {
    return String(value).replace(/\d/g, d => BN_DIGITS[Number(d)]);
}

function getOfficialBdtRate() {
    return typeof BDT_RATE !== 'undefined' ? BDT_RATE : OFFICIAL_BDT_RATE;
}

function bnMoneyFromWei(wei) {
    const bdt = Math.round(parseFloat(ethers.formatEther(wei)) * getOfficialBdtRate());
    return bnNumber(bdt.toLocaleString('en-US'));
}

function bnDate(timestamp) {
    return new Date(Number(timestamp) * 1000).toLocaleDateString('bn-BD', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
}

function prizeTitle(index) {
    const titles = ['১ম পুরস্কার', '২য় পুরস্কার', '৩য় পুরস্কার', '৪র্থ পুরস্কার', '৫ম পুরস্কার'];
    return titles[index] || `${bnNumber(index + 1)}ম পুরস্কার`;
}

function formatBondNumber(value) {
    return bnNumber(String(value).padStart(6, '0'));
}

async function getOfficialLotteryData(lotteryId) {
    const [names, amounts, winners] = await contracts.Lottery.getLotteryCategories(lotteryId);
    const lottery = await contracts.Lottery.lotteries(lotteryId);
    const categories = [];

    for (let i = 0; i < names.length; i++) {
        categories.push({
            name: names[i] || prizeTitle(i),
            title: prizeTitle(i),
            amount: amounts[i],
            declaredWinners: winners[i],
            winningNumbers: await contracts.Lottery.getCategoryWinners(lotteryId, i)
        });
    }

    return { lotteryId, lottery, categories };
}

function officialResultHtml(data) {
    const drawNo = bnNumber(data.lotteryId);
    const dateText = bnDate(data.lottery.timestamp);
    const totalNumbers = data.categories.reduce((sum, category) => sum + category.winningNumbers.length, 0);
    const firstWinningNumber = data.categories.find(category => category.winningNumbers.length > 0)?.winningNumbers[0] || 1000;
    const rangeStart = BigInt(firstWinningNumber);
    const rangeEnd = rangeStart + 999n;

    const summaryRows = data.categories.map(category => {
        const numberCount = category.winningNumbers.length;
        const seriesWinnerCount = numberCount * OFFICIAL_SERIES_COUNT;
        return `
            <tr>
                <td>${bnNumber(seriesWinnerCount)} টি</td>
                <td>৳ ${bnMoneyFromWei(category.amount)} টাকার পুরস্কার</td>
                <td>প্রতি সিরিজের জন্য ${bnNumber(numberCount)} টি</td>
            </tr>
        `;
    }).join('');

    const winnerSections = data.categories.map((category, index) => {
        const numbers = category.winningNumbers.map(n => `<span>${formatBondNumber(n)}</span>`).join('');
        const count = category.winningNumbers.length;
        const columns = count <= 2 ? count || 1 : Math.min(5, count);
        const style = `--winner-columns: ${columns};`;

        return `
            <section class="official-prize-section">
                <h4>${category.title}: প্রতি ${bnMoneyFromWei(category.amount)}/= টাকা; মোট ${bnNumber(category.winningNumbers.length)}টি।</h4>
                <div class="official-winners" style="${style}">
                    ${numbers || '<span>ঘোষিত হয়নি</span>'}
                </div>
            </section>
        `;
    }).join('');

    return `
        <div class="official-result-actions">
            <button class="btn btn-primary" onclick="downloadOfficialLotteryPdf(${data.lotteryId})">Download PDF</button>
        </div>
        <article id="officialResultPage-${data.lotteryId}" class="official-result-page">
            <h2>১০০/- (একশত) টাকা মূল্যমান বাংলাদেশ প্রাইজবন্ডের ${drawNo} তম "ড্র"-এর ফলাফল।</h2>

            <p class="official-paragraph">
                অদ্য ${dateText} তারিখে বাংলাদেশ প্রাইজবন্ডের ${drawNo} তম "ড্র" অনুষ্ঠিত হয়।
                ড্র-তে নির্বাচিত প্রতিটি সাধারণ সংখ্যা সংশ্লিষ্ট সকল ${bnNumber(OFFICIAL_SERIES_COUNT)}টি সিরিজের জন্য প্রযোজ্য।
                অর্থাৎ কোনো সংখ্যার পুরস্কার ঘোষিত হলে AA, BB, CC সহ সকল সিরিজে একই নম্বরের সক্রিয় বন্ড পুরস্কারের অধিকারী হবে।
            </p>

            <p class="official-paragraph">
                ১০০/- (একশত) টাকা মূল্যমান বাংলাদেশ প্রাইজবন্ডসমূহের বিভিন্ন পুরস্কারের বিভাগভিত্তিক বিবরণ নিম্নরূপ:
            </p>

            <table class="official-summary-table">
                <tbody>
                    ${summaryRows}
                    <tr>
                        <td>${bnNumber(totalNumbers * OFFICIAL_SERIES_COUNT)} টি</td>
                        <td colspan="2">সর্বমোট পুরস্কারপ্রাপ্ত বন্ড সংখ্যা; প্রতিটি ঘোষিত নম্বরের জন্য ${bnNumber(OFFICIAL_SERIES_COUNT)}টি সিরিজ।</td>
                    </tr>
                </tbody>
            </table>

            <p class="official-paragraph official-center">
                "ড্র"-তে ${formatBondNumber(rangeStart)} হতে ${formatBondNumber(rangeEnd)}
                নম্বর পর্যন্ত প্রাইজবন্ডসমূহ হতে নিম্নলিখিত সাধারণ সংখ্যা পুরস্কারের জন্য ঘোষিত হয়েছে:
            </p>

            ${winnerSections}

            <div class="official-signature">
                <div class="official-sign-line"></div>
                <p>(মোঃ আক্তার উদ্দিন মেহেদী)</p>
                <p>পরিচালক</p>
                <p>ও</p>
                <p>সচিব</p>
                <p>প্রাইজবন্ড ড্র কমিটি।</p>
            </div>
        </article>
    `;
}

async function renderOfficialLotteryResult(lotteryId, targetId) {
    const target = document.getElementById(targetId);
    if (!target) {
        console.error(`Official result target not found: ${targetId}`);
        return;
    }

    target.innerHTML = '<p class="empty-state">Loading result...</p>';

    try {
        const data = await getOfficialLotteryData(lotteryId);
        target.innerHTML = officialResultHtml(data);
    } catch (error) {
        console.error('Error rendering official lottery result:', error);
        target.innerHTML = `<p class="empty-state">Failed to load result: ${error.message}</p>`;
    }
}

async function downloadOfficialLotteryPdf(lotteryId) {
    const page = document.getElementById(`officialResultPage-${lotteryId}`);
    if (!page) {
        return;
    }

    if (!window.html2canvas || !window.jspdf) {
        window.print();
        return;
    }

    const canvas = await html2canvas(page, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true
    });
    const image = canvas.toDataURL('image/png');
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imageHeight = (canvas.height * pageWidth) / canvas.width;
    let heightLeft = imageHeight;
    let position = 0;

    pdf.addImage(image, 'PNG', 0, position, pageWidth, imageHeight);
    heightLeft -= pageHeight;

    while (heightLeft > 0) {
        position = heightLeft - imageHeight;
        pdf.addPage();
        pdf.addImage(image, 'PNG', 0, position, pageWidth, imageHeight);
        heightLeft -= pageHeight;
    }

    pdf.save(`Prize-Bond-Lottery-${lotteryId}-Result.pdf`);
}

window.renderOfficialLotteryResult = renderOfficialLotteryResult;
window.downloadOfficialLotteryPdf = downloadOfficialLotteryPdf;
