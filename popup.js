// Zen Tab Manager

// 排序模式枚举
const SortMode = {
    COUNT: 'count',
    ALPHA_ASC: 'alpha-asc',
    ALPHA_DESC: 'alpha-desc'
};

// 排序循环顺序
const SORT_CYCLE = ['count', 'alpha-asc', 'alpha-desc'];

// 排序状态配置
const SORT_STATES = {
    'count': { mode: 'count', icon: '⇅', title: '[⇅ 按数量排序]' },
    'alpha-asc': { mode: 'alpha-asc', icon: '↑', title: '[↑ 域名升序]' },
    'alpha-desc': { mode: 'alpha-desc', icon: '↓', title: '[↓ 域名降序]' }
};

// 特殊域名列表（字母排序时排在末尾）
const SPECIAL_DOMAINS = ['浏览器页面', '扩展页面', '本地文件', '其他'];

// 本地存储键名
const STORAGE_KEY = 'zenTabs_sortMode';

const debugInfo = {
    hasBrowserAPI: typeof browser !== 'undefined',
    hasChromeAPI: typeof chrome !== 'undefined',
    browserType: typeof browser !== 'undefined' ? 'Firefox/Zen' : (typeof chrome !== 'undefined' ? 'Chrome' : 'unknown')
};

function debugLog(msg) {
    console.log('[ZenTabs]', msg);
    const panel = document.getElementById('debugPanel');
    if (panel) panel.innerHTML += msg + '<br>';
}

function getBrowserAPI() {
    if (typeof browser !== 'undefined') return browser;
    if (typeof chrome !== 'undefined') return chrome;
    throw new Error('未找到浏览器 API');
}

let browserAPI;
try {
    browserAPI = getBrowserAPI();
} catch (e) {
    debugLog('API 获取失败: ' + e.message);
}

class ZenTabManager {
    constructor() {
        this.tabs = [];
        this.filteredTabs = [];
        this.searchQuery = '';
        this.collapsedDomains = new Set(); // 改为记录折叠的域名，默认展开
        this.sortMode = SortMode.COUNT; // 默认值，后续在 init 中加载
        this.init();
    }

    async init() {
        try {
            debugLog('初始化...');
            this.sortMode = this.loadSortPreference();
            this.bindSearchEvents();
            // 绑定排序按钮事件
            document.getElementById('sortBtn').addEventListener('click', () => this.cycleSortMode());
            // 绑定折叠/展开按钮事件
            document.getElementById('toggleBtn').addEventListener('click', () => this.toggleAllDomains());
            await this.loadTabs();
            this.setupTabListeners();
        } catch (error) {
            debugLog('初始化失败: ' + error.message);
            this.showError('初始化失败', error);
        }
    }

    loadSortPreference() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved && SORT_CYCLE.includes(saved)) {
                return saved;
            }
        } catch (e) {
            console.warn('[ZenTabs] 读取排序偏好失败:', e.message);
        }
        return SortMode.COUNT; // 默认值
    }

    saveSortPreference() {
        try {
            localStorage.setItem(STORAGE_KEY, this.sortMode);
        } catch (e) {
            console.warn('[ZenTabs] 保存排序偏好失败:', e.message);
        }
    }

    getSortIcon() {
        return SORT_STATES[this.sortMode]?.icon || '↕';
    }

    cycleSortMode() {
        const currentIndex = SORT_CYCLE.indexOf(this.sortMode);
        const nextIndex = (currentIndex + 1) % SORT_CYCLE.length;
        this.sortMode = SORT_CYCLE[nextIndex];
        this.saveSortPreference();
        this.render();
    }

    toggleAllDomains() {
        const groups = this.groupByDomain(this.filteredTabs);
        const allCollapsed = groups.every(([domain]) => this.collapsedDomains.has(domain));
        
        if (allCollapsed) {
            // 全部展开
            this.collapsedDomains.clear();
        } else {
            // 全部折叠
            groups.forEach(([domain]) => this.collapsedDomains.add(domain));
        }
        this.render();
    }

    sortDomainGroups(groups) {
        if (!groups || groups.length <= 1) return groups;
        
        // 分离普通域名和特殊域名
        const normalGroups = groups.filter(([domain]) => !SPECIAL_DOMAINS.includes(domain));
        const specialGroups = groups.filter(([domain]) => SPECIAL_DOMAINS.includes(domain));
        
        // 根据排序模式排序普通域名
        let sortedNormal;
        switch (this.sortMode) {
            case SortMode.ALPHA_ASC:
                sortedNormal = normalGroups.sort((a, b) => 
                    a[0].toLowerCase().localeCompare(b[0].toLowerCase())
                );
                break;
            case SortMode.ALPHA_DESC:
                sortedNormal = normalGroups.sort((a, b) => 
                    b[0].toLowerCase().localeCompare(a[0].toLowerCase())
                );
                break;
            case SortMode.COUNT:
            default:
                // 按数量排序（稳定排序，数量相同保持原顺序）
                sortedNormal = normalGroups.sort((a, b) => b[1].length - a[1].length);
                break;
        }
        
        // 特殊域名按 SPECIAL_DOMAINS 数组顺序排列
        const sortedSpecial = specialGroups.sort((a, b) => 
            SPECIAL_DOMAINS.indexOf(a[0]) - SPECIAL_DOMAINS.indexOf(b[0])
        );
        
        return [...sortedNormal, ...sortedSpecial];
    }

    bindSearchEvents() {
        // const searchInput = document.getElementById('searchInput');
        
        // searchInput.addEventListener('input', (e) => {
        //     this.searchQuery = e.target.value.toLowerCase().trim();
        //     this.filterTabs();
        // });
        
        // searchInput.addEventListener('keydown', (e) => {
        //     if (e.key === 'Escape') {
        //         searchInput.value = '';
        //         this.searchQuery = '';
        //         this.filterTabs();
        //         searchInput.blur();
        //     }
        // });
        
        // 延迟聚焦，可能有助于输入法
        // setTimeout(() => searchInput.focus(), 100);

        // let isComposing = false;
        // searchInput.addEventListener('compositionstart', () => { isComposing = true; });
        // searchInput.addEventListener('compositionend', (e) => { 
        //     isComposing = false;
        //     this.searchQuery = e.target.value.toLowerCase().trim();
        //     this.filterTabs();
        // });
        // searchInput.addEventListener('input', (e) => {
        //     if (!isComposing) {
        //         this.searchQuery = e.target.value.toLowerCase().trim();
        //         this.filterTabs();
        //     }
        // });
    }

    setupTabListeners() {
        if (!browserAPI || !browserAPI.tabs) return;
        try {
            browserAPI.tabs.onCreated.addListener(() => this.loadTabs());
            browserAPI.tabs.onRemoved.addListener(() => this.loadTabs());
            browserAPI.tabs.onUpdated.addListener((tabId, changeInfo) => {
                if (changeInfo.status === 'complete' || changeInfo.title) this.loadTabs();
            });
            browserAPI.tabs.onActivated.addListener(() => this.loadTabs());
        } catch (e) {
            debugLog('监听器设置失败: ' + e.message);
        }
    }

    async loadTabs() {
        try {
            if (!browserAPI || !browserAPI.tabs) throw new Error('tabs API 不可用');
            
            const tabs = await browserAPI.tabs.query({});
            if (!tabs || tabs.length === 0) {
                document.getElementById('content').innerHTML = '<div class="empty">📭 没有标签页</div>';
                return;
            }

            // 统计 URL 出现次数，用于标记重复
            const urlCount = {};
            tabs.forEach(tab => {
                if (tab.url) {
                    urlCount[tab.url] = (urlCount[tab.url] || 0) + 1;
                }
            });

            this.tabs = tabs.map(tab => ({
                id: tab.id,
                title: tab.title || '无标题',
                url: tab.url || '',
                active: tab.active || false,
                favIconUrl: tab.favIconUrl,
                domain: this.extractDomain(tab.url),
                isDuplicate: urlCount[tab.url] > 1
            }));

            this.filteredTabs = [...this.tabs];
            this.updateStats();
            this.render();
        } catch (error) {
            debugLog('加载失败: ' + error.message);
            this.showError('无法加载标签页', error);
        }
    }

    extractDomain(url) {
        if (!url) return '其他';
        if (url.startsWith('about:')) return '浏览器页面';
        if (url.startsWith('moz-extension://')) return '扩展页面';
        if (url.startsWith('file://')) return '本地文件';
        try {
            return new URL(url).hostname.replace(/^www\./, '');
        } catch (e) {
            return '其他';
        }
    }

    truncate(text, max) {
        return text && text.length > max ? text.slice(0, max) + '...' : (text || '');
    }

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    filterTabs() {
        if (!this.searchQuery) {
            this.filteredTabs = [...this.tabs];
        } else {
            this.filteredTabs = this.tabs.filter(tab =>
                tab.title.toLowerCase().includes(this.searchQuery) ||
                tab.url.toLowerCase().includes(this.searchQuery) ||
                tab.domain.toLowerCase().includes(this.searchQuery)
            );
        }
        this.render();
    }

    groupByDomain(tabs) {
        const groups = {};
        tabs.forEach(tab => {
            const d = tab.domain || '其他';
            if (!groups[d]) groups[d] = [];
            groups[d].push(tab);
        });
        const entries = Object.entries(groups);
        return this.sortDomainGroups(entries);
    }

    updateStats() {
        const statsEl = document.getElementById('stats');
        if (!statsEl) return;
        
        const domainCount = new Set(this.tabs.map(t => t.domain)).size;
        const duplicateCount = this.tabs.filter(t => t.isDuplicate).length;
        let text = `${this.tabs.length} 标签 · ${domainCount} 域名`;
        if (duplicateCount > 0) {
            text += ` · ${duplicateCount} 重复`;
        }
        statsEl.textContent = text;
    }

    render() {
        // 更新排序按钮图标和 title
        const sortBtn = document.getElementById('sortBtn');
        const sortIcon = document.getElementById('sortIcon');
        if (sortBtn && sortIcon) {
            sortIcon.textContent = this.getSortIcon();
            sortBtn.title = SORT_STATES[this.sortMode]?.title || '排序';
        }

        // 更新折叠/展开按钮图标和 title
        const toggleBtn = document.getElementById('toggleBtn');
        const toggleIcon = document.getElementById('toggleIcon');
        if (toggleBtn && toggleIcon) {
            const groups = this.groupByDomain(this.filteredTabs);
            const allCollapsed = groups.length > 0 && groups.every(([domain]) => this.collapsedDomains.has(domain));
            toggleIcon.textContent = allCollapsed ? '▼' : '▶';
            toggleBtn.title = allCollapsed ? '[▼ 全部展开]' : '[▶ 全部折叠]';
        }

        const content = document.getElementById('content');
        
        if (this.filteredTabs.length === 0) {
            content.innerHTML = '<div class="empty">无匹配结果</div>';
            return;
        }

        const groups = this.groupByDomain(this.filteredTabs);
        let html = '';

        groups.forEach(([domain, tabs]) => {
            const isExpanded = this.searchQuery || !this.collapsedDomains.has(domain);
            const faviconUrl = tabs[0].favIconUrl;
            const favicon = faviconUrl ?
                `<img src="${faviconUrl}" onerror="this.parentElement.textContent='🔧'" crossorigin="anonymous">` : '🔧';

            html += `<div class="domain-group ${isExpanded ? 'expanded' : ''}" data-domain="${this.escapeHtml(domain)}" ${faviconUrl ? `data-favicon="${faviconUrl}"` : ''}>
                <div class="domain-header">
                    <span class="collapse-icon">▸</span>
                    <div class="domain-favicon">${favicon}</div>
                    <div class="domain-info">
                        <span class="domain-name">${this.escapeHtml(domain)}</span>
                        <span class="domain-count">· ${tabs.length}</span>
                    </div>
                    <button class="domain-close" data-action="closeDomain">×</button>
                </div>
                <div class="tabs-list">${tabs.map(tab => this.renderTab(tab)).join('')}</div>
            </div>`;
        });

        content.innerHTML = html;
        this.bindContentEvents();
    }

    renderTab(tab) {
        const favicon = tab.favIconUrl ?
            `<img src="${tab.favIconUrl}" onerror="this.parentElement.textContent='📄'">` : '📄';
        const classes = ['tab-item'];
        if (tab.active) classes.push('active');
        if (tab.isDuplicate) classes.push('duplicate');
        
        return `<div class="${classes.join(' ')}" data-id="${tab.id}" title="${this.escapeHtml(tab.url)}">
            <span class="collapse-marker">${tab.active ? '▸' : '　'}</span>
            <div class="tab-favicon">${favicon}</div>
            <span class="tab-title">${this.escapeHtml(this.truncate(tab.title, 42))}</span>
            <button class="tab-close" data-action="closeTab">×</button>
        </div>`;
    }

    bindContentEvents() {
        const content = document.getElementById('content');
        
        // 移除旧的事件监听器，使用事件委托
        content.onclick = (e) => {
            const target = e.target;
            
            // 关闭单个标签
            if (target.dataset.action === 'closeTab') {
                e.stopPropagation();
                const tabItem = target.closest('.tab-item');
                if (tabItem) this.closeTab(parseInt(tabItem.dataset.id));
                return;
            }
            
            // 关闭域名下所有标签
            if (target.dataset.action === 'closeDomain') {
                e.stopPropagation();
                const group = target.closest('.domain-group');
                if (group) this.closeDomainTabs(group.dataset.domain);
                return;
            }
            
            // 点击标签项激活
            const tabItem = target.closest('.tab-item');
            if (tabItem && !target.dataset.action) {
                this.activateTab(parseInt(tabItem.dataset.id));
                return;
            }
            
            // 点击域名头部折叠/展开
            const header = target.closest('.domain-header');
            if (header && !target.dataset.action) {
                const group = header.closest('.domain-group');
                if (group) this.toggleDomain(group.dataset.domain);
            }
        };
    }

    toggleDomain(domain) {
        if (this.collapsedDomains.has(domain)) {
            this.collapsedDomains.delete(domain);
        } else {
            this.collapsedDomains.add(domain);
        }
        this.render();
    }

    async activateTab(tabId) {
        try {
            const tab = await browserAPI.tabs.update(tabId, { active: true });
            if (tab && tab.windowId && browserAPI.windows) {
                await browserAPI.windows.update(tab.windowId, { focused: true });
            }
        } catch (error) {
            this.showToast('激活失败: ' + error.message, 'error');
        }
    }

    async closeTab(tabId) {
        // 添加移除动画
        const el = document.querySelector(`.tab-item[data-id="${tabId}"]`);
        if (el) {
            el.classList.add('removing');
        }
        // 先从本地数据移除
        this.tabs = this.tabs.filter(t => t.id !== tabId);
        this.filteredTabs = this.filteredTabs.filter(t => t.id !== tabId);
        this.updateStats();
        // 后台执行实际关闭
        browserAPI.tabs.remove(tabId).catch(() => {});
        // 延迟重新渲染
        setTimeout(() => this.render(), 150);
    }

    async closeDomainTabs(domain) {
        const toClose = this.tabs.filter(t => t.domain === domain);
        if (!toClose.length) return;
        
        // 添加移除动画
        const group = document.querySelector(`.domain-group[data-domain="${domain}"]`);
        if (group) {
            group.style.opacity = '0';
            group.style.transform = 'translateX(20px)';
            group.style.transition = 'all 0.15s ease';
        }
        
        // 先从本地数据移除
        const ids = toClose.map(t => t.id);
        this.tabs = this.tabs.filter(t => t.domain !== domain);
        this.filteredTabs = this.filteredTabs.filter(t => t.domain !== domain);
        this.updateStats();
        // 后台执行实际关闭
        browserAPI.tabs.remove(ids).catch(() => {});
        // 延迟重新渲染
        setTimeout(() => this.render(), 150);
    }

    showError(title, error) {
        document.getElementById('content').innerHTML = `<div class="error">
            <div style="font-size:28px;margin-bottom:8px">⚠️</div>
            <div style="font-weight:600">${title}</div>
            <div>${error?.message || '未知错误'}</div>
            <button class="retry-btn" id="retryBtn">重试</button>
        </div>`;
        document.getElementById('retryBtn')?.addEventListener('click', () => this.loadTabs());
        document.getElementById('stats').textContent = '加载失败';
    }

    showToast(msg, type = 'success') {
        const container = document.getElementById('toastContainer');
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.style.borderLeft = `3px solid ${type === 'error' ? '#ef4444' : '#10b981'}`;
        toast.innerHTML = `<span>${type === 'error' ? '✕' : '✓'}</span><span>${msg}</span>`;
        container.appendChild(toast);
        setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 300); }, 2000);
    }
}

// 初始化
let app;
document.addEventListener('DOMContentLoaded', () => { app = new ZenTabManager(); });
