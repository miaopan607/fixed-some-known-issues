// ==UserScript==
// @name         GitHub 修复了一些已知问题
// @namespace    http://tampermonkey.net/
// @version      1.2
// @description  把 GitHub 网站上显示的提交消息全部替换成“修复了一些已知问题” 
// @author       miaopan607
// @match        https://github.com/*
// @icon         https://github.githubassets.com/favicons/favicon.svg
// @homepageURL  https://github.com/miaopan607/fixed-some-known-issues
// @license      MIT
// @grant        none
// ==/UserScript==

(function () {
	'use strict';

	/**
	 * 配置常量
	 */
	const CONFIG = {
		NEW_MESSAGE: "修复了一些已知问题",
		FIXED_ATTR: "data-fixed-issues", // 用于标记已处理元素的属性
		MAX_HASH_LENGTH: 40,             // 提交哈希的最大长度 (SHA-1)
		MIN_HASH_LENGTH: 7,              // 提交哈希的最小长度
	};

	/**
	 * 目标选择器列表
	 * 使用 :not([...]) 过滤已处理元素，大幅减少重复计算
	 */
	const TARGET_SELECTORS = [
		// 1. 【经典 UI】Commit 列表/文件列表标题容器
		// 这是一个容器，里面可能包含 "Merge pull request..." 文本和 <a> 链接
		`p.commit-title:not([${CONFIG.FIXED_ATTR}="true"])`,
		`.markdown-title:not([${CONFIG.FIXED_ATTR}="true"])`,

		// 2. 【新版 React UI】Commit 详情页头部
		// 用户提供的例子：class="CommitHeader-module__commitMessageContainer__..."
		`[class*="CommitHeader-module__commitMessageContainer"]:not([${CONFIG.FIXED_ATTR}="true"])`,

		// 3. 【新版 React UI】文件列表中的 Commit 信息
		`[class*="react-directory-commit-message"]:not([${CONFIG.FIXED_ATTR}="true"])`,
		`span[data-testid="latest-commit-message"]:not([${CONFIG.FIXED_ATTR}="true"])`,

		// 4. 【PR / Issue 时间轴】引用提交
		`a[id^="commit-link-"]:not([${CONFIG.FIXED_ATTR}="true"])`,

		// 5. 【新版 React 列表视图】
		// 针对 data-listview-item-title-container 容器内部的链接
		// 直接选中内部 a 标签以保留外层 h4/span 的样式
		`[data-listview-item-title-container="true"] a[href*="/commit/"]:not([${CONFIG.FIXED_ATTR}="true"])`,
		`[class*="CommitRow-module__ListItemTitle"] a[href*="/commit/"]:not([${CONFIG.FIXED_ATTR}="true"])`,

		// 6. 【兜底策略】直接查找特定的 Commit 链接
		// 仅匹配作为主要链接的 a 标签，防止误伤其他导航链接
		`a.Link--primary[href*="/commit/"]:not([${CONFIG.FIXED_ATTR}="true"])`,
		`a.Link--secondary[href*="/commit/"]:not([${CONFIG.FIXED_ATTR}="true"])`
	];

	/**
	 * 核心处理逻辑：核平并重建元素
	 * @param {HTMLElement} element 需要处理的 DOM 元素
	 */
	function nukeAndReplace(element) {
		// 双重检查：如果已经处理过，直接跳过 (防止 MutationObserver 重复触发)
		if (element.getAttribute(CONFIG.FIXED_ATTR) === "true") return;

		// 检查父级是否已被处理 (避免重复处理子元素)
		// 如果父容器已经被“核平”并重建了，里面的子元素其实是新创建的，但为了保险起见
		if (element.closest(`[${CONFIG.FIXED_ATTR}="true"]`) && element.closest(`[${CONFIG.FIXED_ATTR}="true"]`) !== element) {
			return;
		}

		// --- 智能排除逻辑 ---

		const textContent = element.textContent.trim();

		// 1. 排除纯 Hash (例如 "aafa1b0")，通常这只是一个引用，不是提交信息
		// 但如果是 Commit 详情页的大标题 (CommitHeader)，即使是 Hash 也要替换
		const isDetailHeader = element.className.includes('CommitHeader') || element.className.includes('markdown-title');
		if (!isDetailHeader) {
			const hashRegex = new RegExp(`^[0-9a-f]{${CONFIG.MIN_HASH_LENGTH},${CONFIG.MAX_HASH_LENGTH}}$`, 'i');
			if (hashRegex.test(textContent)) return;
		}

		// 2. 排除头像 (img 标签)
		if (element.querySelector('img')) return;

		// 3. 排除空内容
		if (!textContent) return;

		// --- 替换逻辑 ---

		if (element.tagName === 'A') {
			// Case A: 传入的是链接本身
			// 直接修改文本和 title，保留原有类名和结构，避免嵌套 a > a
			element.textContent = CONFIG.NEW_MESSAGE;
			element.setAttribute('title', CONFIG.NEW_MESSAGE);
		} else {
			// Case B: 传入的是容器 (如 p.commit-title)
			// 需要提取链接并重建，以去除混合文本节点

			const innerLink = element.querySelector('a[href*="/commit/"]');
			let newContentNode = null;

			if (innerLink) {
				// 方案：克隆原链接，保留所有属性 (class, style, data-pjax, etc.)
				const clonedLink = innerLink.cloneNode(true);
				clonedLink.textContent = CONFIG.NEW_MESSAGE;
				clonedLink.setAttribute('title', CONFIG.NEW_MESSAGE);
				
				// 重要：给新元素也打上标记，防止被 CSS 兜底规则误伤隐藏
				clonedLink.setAttribute(CONFIG.FIXED_ATTR, "true");
				
				newContentNode = clonedLink;
			} else {
				// 纯文本替换
				newContentNode = document.createTextNode(CONFIG.NEW_MESSAGE);
			}

			// 清空容器
			element.innerHTML = '';
			element.appendChild(newContentNode);
			
			// 容器也加上 title
			element.setAttribute('title', CONFIG.NEW_MESSAGE);
		}

		// 标记为已处理
		element.setAttribute(CONFIG.FIXED_ATTR, "true");
	}

	/**
	 * 扫描并修复页面
	 */
	function scanAndFix() {
		TARGET_SELECTORS.forEach(selector => {
			// 使用 querySelectorAll 获取当前页面所有匹配元素
			const elements = document.querySelectorAll(selector);
			// 转换为数组进行遍历 (兼容性好)
			Array.from(elements).forEach(el => nukeAndReplace(el));
		});
	}

	/**
	 * 注入样式，隐藏未处理的提交信息
	 * 解决 React 重新渲染导致的文字闪烁问题
	 */
	function injectStyle() {
		const style = document.createElement('style');
		// 构造 CSS 规则：将 TARGET_SELECTORS 中未标记 fixed-issues 的元素文字设为透明
		const selectors = TARGET_SELECTORS.join(',\n');
		style.textContent = `
			${selectors} {
				color: transparent !important;
				visibility: hidden; /* 双重保险 */
			}
			
			/* 隐藏烦人的“显示详情”按钮 (...) */
			button[data-testid="commit-row-show-description-button"],
			button[data-testid="latest-commit-details-toggle"] {
				display: none !important;
			}
		`;
		document.head.appendChild(style);
	}

	/**
	 * 调度器：使用 requestAnimationFrame 优化性能并提高响应速度
	 */
	let isScheduled = false;
	function scheduleScan() {
		if (isScheduled) return;
		isScheduled = true;

		const run = () => {
			try {
				scanAndFix();
			} finally {
				isScheduled = false;
			}
		};

		// 使用 requestAnimationFrame 保证在下一帧渲染前执行，比 requestIdleCallback 更快且不闪烁
		requestAnimationFrame(run);
	}

	// ==========================================
	// 初始化
	// ==========================================

	// 0. 注入样式
	injectStyle();

	// 1. 立即执行一次
	scheduleScan();
	// 稍微延迟再次执行，确保动态加载的内容被捕获
	setTimeout(scheduleScan, 500);

	// 2. 建立 MutationObserver 监听 DOM 变化
	const observer = new MutationObserver((mutations) => {
		// 性能优化：只在有节点添加时才触发
		let shouldScan = false;
		for (const mutation of mutations) {
			if (mutation.addedNodes.length > 0) {
				shouldScan = true;
				break;
			}
		}

		if (shouldScan) {
			scheduleScan();
		}
	});

	// 开始监听 document.body
	observer.observe(document.body, {
		childList: true,
		subtree: true
	});

})();
