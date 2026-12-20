package main

import (
	"fmt"
	"strings"

	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
)

func buildParameterInfo(schema map[string]interface{}) string {
	var info strings.Builder

	properties, found, err := unstructured.NestedMap(schema, "properties")
	if err != nil || !found {
		return "No parameter information available"
	}

	requiredFields, _, _ := unstructured.NestedStringSlice(schema, "required")
	requiredSet := make(map[string]bool)
	for _, field := range requiredFields {
		requiredSet[field] = true
	}

	for paramName, paramDef := range properties {
		paramMap, ok := paramDef.(map[string]any)
		if !ok {
			continue
		}

		required := ""
		if requiredSet[paramName] {
			required = " (required)"
		}

		paramType, _, _ := unstructured.NestedString(paramMap, "type")
		description, _, _ := unstructured.NestedString(paramMap, "description")

		info.WriteString(fmt.Sprintf("  %s%s", paramName, required))
		if paramType != "" {
			info.WriteString(fmt.Sprintf(" [%s]", paramType))
		}
		if description != "" {
			info.WriteString(fmt.Sprintf(": %s", description))
		}

		enumValues, found, _ := unstructured.NestedSlice(paramMap, "enum")
		if found && len(enumValues) > 0 {
			var enumStrings []string
			for _, val := range enumValues {
				if str, ok := val.(string); ok {
					enumStrings = append(enumStrings, str)
				}
			}
			if len(enumStrings) > 0 {
				info.WriteString(fmt.Sprintf(" (options: %s)", strings.Join(enumStrings, ", ")))
			}
		}

		info.WriteString("\n")
	}

	return info.String()
}
