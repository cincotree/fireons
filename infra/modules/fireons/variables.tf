variable "project" {
  type    = string
  default = "fireons"
}

variable "environment" {
  type = string
}

variable "region" {
  type = string
}

variable "github_repository" {
  type = string
}

variable "github_oidc_provider_arn" {
  type = string
}

variable "webapp_domain" {
  type = string
}

variable "api_domain" {
  type = string
}

variable "analytics_connect_src" {
  type    = list(string)
  default = ["https://eu.i.posthog.com"]
}

variable "enable_custom_domains" {
  type    = bool
  default = false
}

variable "lambda_web_adapter_layer_arn" {
  type = string
}

variable "api_reserved_concurrency" {
  type = number
}

variable "api_memory_mb" {
  type = number
}

variable "scheduled_jobs" {
  type = map(object({
    job                 = string
    schedule_expression = string
  }))
  default = {}
}

