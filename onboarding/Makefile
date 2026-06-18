# Makefile for the Zcash Android Wallet SDK onboarding course (Docusaurus).
# Wraps plain npx invocations so the interface matches every other project.

NPX := npx

.PHONY: help
help: ## Ask for help!
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | \
		awk 'BEGIN {FS = ":.*?## "}; \
		{printf "\033[36m%-30s\033[0m %s\n", $$1, $$2}'

.PHONY: install
install: ## Install npm dependencies
	npm install

.PHONY: dev
dev: ## Run the Docusaurus dev server
	$(NPX) docusaurus start

.PHONY: build
build: ## Build the static site
	$(NPX) docusaurus build

.PHONY: preview
preview: ## Serve the built static site locally
	$(NPX) docusaurus serve

.PHONY: check-format
check-format: ## Check Prettier formatting
	$(NPX) prettier --check .

.PHONY: format
format: ## Apply Prettier formatting
	$(NPX) prettier --write .

.PHONY: audit
audit: ## Run npm audit (production deps)
	npm audit --omit=dev

.PHONY: clean-doc
clean-doc: ## Remove build artifacts (keeps node_modules)
	$(NPX) docusaurus clear
	rm -rf build .docusaurus
	rm -rf 404.html index.html sitemap.xml search-index.json \
		.nojekyll assets img

.PHONY: clean
clean: clean-doc ## Remove build artifacts and node_modules
	rm -rf node_modules
